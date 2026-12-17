import { readFileSync } from "node:fs";
import path from "node:path";

import { mockMnemonicAccount } from "@maroni/core";
import { encryptedMnemonic1 } from "@maroni/test-utils";

import { type KeyValueStorage } from "./persistor";
import { parseBackupFile, prepareWebBackup, reloadWithBackup } from "../hooks/backup";
import { readStoredAccountsRecord } from "../hooks/session";
import { accountsActions } from "../slices/accounts/accounts";
import { contactsActions } from "../slices/contacts";
import { initializePersistence, makeStore } from "../store";
import {
  NONCE_NAME,
  WRAPPED_NONCE_KEY,
  decryptBackupNonce,
  hasStoredNonce,
  unlockOrCreateUserNonce,
  unlockOrCreateUserNonceWithWrap,
} from "../utils/localEncryptionKey";

/**
 * A web wallet as the previous storage code wrote it: redux-persist records encrypted with
 * crypto-js. It was captured from that code right before it was removed, with one seed
 * account, one social account with a key backup time, and one contact.
 */
type LegacyFixture = {
  key: string;
  nonce: string;
  backup: {
    "persist:accounts": string;
    "persist:root": string;
    user_requirements_nonce: string;
  };
};

const isLegacyFixture = (value: unknown): value is LegacyFixture =>
  typeof value === "object" && value !== null && "key" in value && "backup" in value;

const loadFixture = (): LegacyFixture => {
  const fixture: unknown = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "legacyWebBackup.fixture.json"), "utf8")
  );
  if (!isLegacyFixture(fixture)) {
    throw new Error("The legacy web backup fixture is not in the expected shape.");
  }
  return fixture;
};

const legacy = loadFixture();

const SEED_ACCOUNT_PKH = "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h";
const SOCIAL_ACCOUNT_PKH = "tz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf";
const CONTACT = { name: "Alice", pkh: SEED_ACCOUNT_PKH, network: "mainnet" };

const makeStorage = (entries: Map<string, string>): KeyValueStorage => ({
  getItem: async key => Promise.resolve(entries.get(key) ?? null),
  setItem: async (key, value) => {
    entries.set(key, value);
    return Promise.resolve();
  },
  removeItem: async key => {
    entries.delete(key);
    return Promise.resolve();
  },
});

const start = async (
  entries: Map<string, string>,
  nonce: string,
  onRestoreError?: (error: unknown) => void
) => {
  const store = makeStore();
  const { persistor } = initializePersistence(store, nonce, makeStorage(entries), onRestoreError);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  return { store, persistor };
};

const legacyEntries = () =>
  new Map([
    ["persist:accounts", legacy.backup["persist:accounts"]],
    ["persist:root", legacy.backup["persist:root"]],
  ]);

const everythingStored = (entries: Map<string, string>) => Array.from(entries.values()).join("\n");

const expectLegacyWallet = (state: ReturnType<ReturnType<typeof makeStore>["getState"]>) => {
  expect(state.accounts.items.map(account => account.address.pkh)).toEqual([
    SEED_ACCOUNT_PKH,
    SOCIAL_ACCOUNT_PKH,
  ]);
  expect(state.accounts.items[1]).toMatchObject({
    type: "social",
    label: "dana.k@example.com",
    backedUpAt: "2026-12-09T10:00:00.000Z",
  });
  expect(state.accounts.defaultAccount?.address.pkh).toBe(SEED_ACCOUNT_PKH);
  expect(state.contacts).toEqual({ [CONTACT.pkh]: CONTACT });
};

// The fields of a stored accounts record that the login screen reads.
const loginFields = (record: string | null) => {
  const fields: unknown = JSON.parse(record ?? "{}");
  return typeof fields === "object" && fields !== null
    ? Object.fromEntries(
        Object.entries(fields).filter(([field]) =>
          ["defaultAccount", "seedPhrases", "secretKeys"].includes(field)
        )
      )
    : {};
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("web storage", () => {
  it("encrypts everything except what the login screen needs", async () => {
    const entries = new Map<string, string>();
    const { store, persistor } = await start(entries, legacy.nonce);
    const account = mockMnemonicAccount(0);

    store.dispatch(accountsActions.addAccount(account));
    store.dispatch(accountsActions.setDefaultAccount());
    store.dispatch(contactsActions.upsert(CONTACT));
    await persistor.flush();
    persistor.pause();

    expect(Array.from(entries.keys()).toSorted()).toEqual([
      "maroni:persist:v1:accounts",
      "maroni:persist:v1:root",
    ]);
    const stored = everythingStored(entries);
    expect(stored).not.toContain("Alice");
    expect(stored).not.toContain(account.pk);
    expect(stored).not.toContain("mainnet");

    const accounts: unknown = JSON.parse(entries.get("maroni:persist:v1:accounts") ?? "{}");
    expect(accounts).toMatchObject({
      defaultAccount: JSON.stringify(store.getState().accounts.defaultAccount),
      seedPhrases: "{}",
      secretKeys: "{}",
    });
  });

  it("reads back what it stored, and nothing with another nonce", async () => {
    const entries = new Map<string, string>();
    const first = await start(entries, legacy.nonce);
    const account = mockMnemonicAccount(0);
    first.store.dispatch(accountsActions.addAccount(account));
    first.store.dispatch(contactsActions.upsert(CONTACT));
    await first.persistor.flush();
    first.persistor.pause();

    const next = await start(entries, legacy.nonce);
    next.persistor.pause();
    expect(next.persistor.getState().failed).toBe(false);
    expect(next.store.getState().accounts.items).toEqual([account]);
    expect(next.store.getState().contacts).toEqual({ [CONTACT.pkh]: CONTACT });

    const onRestoreError = vi.fn<(error: unknown) => void>();
    const other = await start(new Map(entries), "0".repeat(64), onRestoreError);
    other.persistor.pause();
    expect(other.persistor.getState().failed).toBe(true);
    expect(onRestoreError).toHaveBeenCalledTimes(2);
    expect(other.store.getState().accounts.items).toEqual([]);
  });

  it("refuses stored data that should be encrypted and is not", async () => {
    const plainRoot = JSON.stringify({
      contacts: JSON.stringify({ [CONTACT.pkh]: { ...CONTACT, name: "Mallory" } }),
      _persist: JSON.stringify({ version: 13, rehydrated: true }),
    });
    const entries = new Map([["maroni:persist:v1:root", plainRoot]]);
    const onRestoreError = vi.fn<(error: unknown) => void>();

    const { store, persistor } = await start(entries, legacy.nonce, onRestoreError);
    await persistor.flush();
    persistor.pause();

    expect(onRestoreError).toHaveBeenCalledTimes(1);
    expect(store.getState().contacts).toEqual({});
    expect(entries.get("maroni:persist:v1:root:unreadable")).toBe(plainRoot);
  });
});

describe("upgrade from the older web layout", () => {
  it("loads a wallet stored by the previous code and moves it to the new layout", async () => {
    const entries = legacyEntries();

    const { store, persistor } = await start(entries, legacy.nonce);
    expectLegacyWallet(store.getState());
    await persistor.flush();
    persistor.pause();

    // The old records are removed once the new ones have been saved and read back.
    expect(Array.from(entries.keys()).toSorted()).toEqual([
      "maroni:persist:v1:accounts",
      "maroni:persist:v1:root",
    ]);
    expect(everythingStored(entries)).not.toContain("U2FsdGVk");

    const next = await start(entries, legacy.nonce);
    next.persistor.pause();
    expectLegacyWallet(next.store.getState());
  });

  it("leaves old records that cannot be read as the only copy, so a later start can read them", async () => {
    const entries = legacyEntries();
    const onRestoreError = vi.fn<(error: unknown) => void>();

    const failed = await start(entries, "0".repeat(64), onRestoreError);
    failed.store.dispatch(contactsActions.upsert({ ...CONTACT, name: "Mallory" }));
    await failed.persistor.flush();
    failed.persistor.pause();

    expect(onRestoreError).toHaveBeenCalledTimes(2);
    expect(failed.store.getState().accounts.items).toEqual([]);
    // Nothing was saved under the new keys: that would hide the old records for good.
    expect(Array.from(entries.keys()).toSorted()).toEqual(["persist:accounts", "persist:root"]);
    expect(entries.get("persist:accounts")).toBe(legacy.backup["persist:accounts"]);
    expect(entries.get("persist:root")).toBe(legacy.backup["persist:root"]);

    const next = await start(entries, legacy.nonce);
    next.persistor.pause();
    expectLegacyWallet(next.store.getState());
  });

  it("removes an old record that an earlier session saved anew but did not get to remove", async () => {
    const entries = legacyEntries();
    const first = await start(entries, legacy.nonce);
    await first.persistor.flush();
    first.persistor.pause();
    // The tab was closed between saving the new records and removing the old ones.
    entries.set("persist:accounts", legacy.backup["persist:accounts"]);
    entries.set("persist:root", legacy.backup["persist:root"]);

    const next = await start(entries, legacy.nonce);
    await next.persistor.flush();
    next.persistor.pause();

    expectLegacyWallet(next.store.getState());
    expect(Array.from(entries.keys()).toSorted()).toEqual([
      "maroni:persist:v1:accounts",
      "maroni:persist:v1:root",
    ]);
  });

  it("keeps what the login screen reads available before and after the move", async () => {
    localStorage.setItem("persist:accounts", legacy.backup["persist:accounts"]);
    localStorage.setItem("persist:root", legacy.backup["persist:root"]);
    const before = loginFields(readStoredAccountsRecord());
    expect(before).toHaveProperty("defaultAccount");

    const store = makeStore();
    const { persistor } = initializePersistence(store, legacy.nonce);
    await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
    await persistor.flush();
    persistor.pause();

    expect(localStorage.getItem("persist:accounts")).toBeNull();
    expect(loginFields(readStoredAccountsRecord())).toEqual(before);
  });

  it("refuses old records whose protected fields are not encrypted", async () => {
    const root: unknown = JSON.parse(legacy.backup["persist:root"]);
    const entries = legacyEntries();
    entries.set(
      "persist:root",
      JSON.stringify({
        ...(typeof root === "object" ? root : {}),
        contacts: JSON.stringify({ [CONTACT.pkh]: { ...CONTACT, name: "Mallory" } }),
      })
    );
    const onRestoreError = vi.fn<(error: unknown) => void>();

    const { store, persistor } = await start(entries, legacy.nonce, onRestoreError);
    persistor.pause();

    expect(onRestoreError).toHaveBeenCalledTimes(1);
    expect(store.getState().contacts).toEqual({});
    // The accounts record is independent and still loads.
    expect(store.getState().accounts.items).toHaveLength(2);
  });

  it("refuses the captured synthetic backup whose mnemonic has no saved seed", async () => {
    const parsed = parseBackupFile(JSON.stringify(legacy.backup));
    await expect(prepareWebBackup(parsed.backup, legacy.key)).rejects.toThrow(
      "Invalid backup file."
    );
  });

  it("imports a backup file made by the previous code", async () => {
    const accounts: unknown = JSON.parse(legacy.backup["persist:accounts"]);
    if (typeof accounts !== "object" || accounts === null || Array.isArray(accounts)) {
      throw new Error("Expected a legacy accounts record.");
    }
    // The captured synthetic account has no seed. Complete its readable credentials while
    // keeping the previous code's encrypted fields unchanged.
    const file = JSON.stringify({
      ...legacy.backup,
      "persist:accounts": JSON.stringify({
        ...accounts,
        seedPhrases: JSON.stringify({ mockPrint: encryptedMnemonic1 }),
      }),
    });
    const parsed = parseBackupFile(file);
    expect(parsed.defaultAccount).toEqual({ type: "mnemonic", seedFingerPrint: "mockPrint" });

    await expect(prepareWebBackup(parsed.backup, "another key")).rejects.toThrow(
      "Invalid backup file."
    );
    const staged = await prepareWebBackup(parsed.backup, legacy.key);
    expect(staged.nonce).toBe(legacy.nonce);
    expect(staged.backup["persist:accounts"]).toBeNull();
    expect(staged.backup["persist:root"]).toBeNull();

    await reloadWithBackup(staged.backup, null, () => {});
    expect(localStorage.getItem("persist:accounts")).toBeNull();
    expect(localStorage.getItem(NONCE_NAME)).toBe(legacy.backup.user_requirements_nonce);

    const store = makeStore();
    const { persistor } = initializePersistence(store, staged.nonce);
    await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
    persistor.pause();
    expectLegacyWallet(store.getState());
  });
});

describe("the nonce", () => {
  it("creates one for a new wallet and unwraps it again with the same secret", async () => {
    expect(hasStoredNonce()).toBe(false);

    const nonce = await unlockOrCreateUserNonce("the wallet's seed phrase");

    expect(nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(sessionStorage.getItem(NONCE_NAME)).toBe(nonce);
    expect(hasStoredNonce()).toBe(true);
    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).not.toContain(nonce);
    expect(localStorage.getItem(NONCE_NAME)).toBeNull();

    sessionStorage.clear();
    await expect(unlockOrCreateUserNonce("the wallet's seed phrase")).resolves.toBe(nonce);
  });

  it.each([false, true])(
    "rejects a dropped wrapper and preserves prior unlock data, legacy=%s",
    async migrating => {
      if (migrating) {
        localStorage.setItem(NONCE_NAME, legacy.backup.user_requirements_nonce);
      }
      localStorage.setItem("maroni:passkey-unlock:v1", "existing passkey entry");
      const setItem = vi.spyOn(localStorage, "setItem");
      const original = setItem.getMockImplementation();
      setItem.mockImplementation((key, value) => {
        if (key !== WRAPPED_NONCE_KEY) {
          original?.(key, value);
        }
      });
      try {
        await expect(
          unlockOrCreateUserNonce(migrating ? legacy.key : "new seed phrase")
        ).rejects.toThrow("wallet could not be saved");
        expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBeNull();
        expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
        expect(localStorage.getItem(NONCE_NAME)).toBe(
          migrating ? legacy.backup.user_requirements_nonce : null
        );
        expect(localStorage.getItem("maroni:passkey-unlock:v1")).toBe("existing passkey entry");
      } finally {
        if (original) {
          setItem.mockImplementation(original);
        } else {
          setItem.mockRestore();
        }
      }
    }
  );

  it("never replaces a stored nonce that the secret does not unwrap", async () => {
    await unlockOrCreateUserNonce("the wallet's seed phrase");
    const wrapped = localStorage.getItem(WRAPPED_NONCE_KEY);
    sessionStorage.clear();

    await expect(unlockOrCreateUserNonce("another wallet's seed phrase")).rejects.toThrow(
      "could not be unlocked"
    );

    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBe(wrapped);
    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
  });

  it("replaces a nonce the secret does not open only when asked, with the root record it encrypted", async () => {
    const earlier = await unlockOrCreateUserNonce("a seed phrase whose first save failed");
    const leftover = localStorage.getItem(WRAPPED_NONCE_KEY);
    localStorage.setItem("maroni:persist:v1:root", "root record of the leftover nonce");
    localStorage.setItem("maroni:passkey-unlock:v1", "passkey entry of the leftover nonce");
    sessionStorage.clear();

    // The same secret opens it, so it is kept.
    await expect(
      unlockOrCreateUserNonceWithWrap("a seed phrase whose first save failed", {
        replaceUnopenable: true,
      })
    ).resolves.toEqual({ nonce: earlier, wrappedNonce: leftover });
    expect(localStorage.getItem("maroni:persist:v1:root")).toBe(
      "root record of the leftover nonce"
    );
    sessionStorage.clear();

    const { nonce, wrappedNonce } = await unlockOrCreateUserNonceWithWrap("another seed phrase", {
      replaceUnopenable: true,
    });

    expect(nonce).not.toBe(earlier);
    expect(wrappedNonce).not.toBe(leftover);
    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBe(wrappedNonce);
    await expect(decryptBackupNonce(wrappedNonce, "another seed phrase")).resolves.toBe(nonce);
    expect(sessionStorage.getItem(NONCE_NAME)).toBe(nonce);
    expect(localStorage.getItem("maroni:persist:v1:root")).toBeNull();
    expect(localStorage.getItem("maroni:passkey-unlock:v1")).toBeNull();
  });

  it("takes over a nonce wrapped by the previous code", async () => {
    localStorage.setItem(NONCE_NAME, legacy.backup.user_requirements_nonce);
    expect(hasStoredNonce()).toBe(true);

    await expect(unlockOrCreateUserNonce("another key")).rejects.toThrow("could not be unlocked");
    expect(localStorage.getItem(NONCE_NAME)).toBe(legacy.backup.user_requirements_nonce);
    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBeNull();

    await expect(unlockOrCreateUserNonce(legacy.key)).resolves.toBe(legacy.nonce);
    expect(localStorage.getItem(NONCE_NAME)).toBeNull();
    const wrapped = localStorage.getItem(WRAPPED_NONCE_KEY) ?? "";
    await expect(decryptBackupNonce(wrapped, legacy.key)).resolves.toBe(legacy.nonce);
    await expect(decryptBackupNonce(wrapped, "another key")).resolves.toBeNull();
  });

  it("unwraps a nonce from a backup file in either format", async () => {
    await expect(
      decryptBackupNonce(legacy.backup.user_requirements_nonce, legacy.key)
    ).resolves.toBe(legacy.nonce);
    await expect(
      decryptBackupNonce(legacy.backup.user_requirements_nonce, "another key")
    ).resolves.toBeNull();
  });
});

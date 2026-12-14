import {
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";
import { encryptedMnemonic1 } from "@maroni/test-utils";

import { prepareDesktopBackup, prepareWebBackup, reloadWithBackup } from "./backup";
import { hasBackupAccountSecrets } from "./backupCredentials";
import { VERSION } from "../migrations";
import { accountsActions } from "../slices/accounts/accounts";
import { initializePersistence, makeStore } from "../store";
import { WRAPPED_NONCE_KEY, unlockOrCreateUserNonce } from "../utils/localEncryptionKey";

const first = mockMnemonicAccount(0, { seedFingerPrint: "first" });
const second = mockMnemonicAccount(1, { seedFingerPrint: "second" });
const key = mockSecretKeyAccount(2);
const laterKey = mockSecretKeyAccount(3);
const ledger = mockLedgerAccount(4);
const social = mockSocialAccount(5);
const mixed = () => ({
  items: [first, ledger, social, second, key, laterKey],
  defaultAccount: first,
  seedPhrases: { first: encryptedMnemonic1, second: encryptedMnemonic1 },
  secretKeys: { [key.address.pkh]: encryptedMnemonic1, [laterKey.address.pkh]: encryptedMnemonic1 },
});
const fileOf = (accounts: Record<string, unknown>, version = VERSION) =>
  JSON.stringify({
    "persist:accounts": JSON.stringify({
      ...Object.fromEntries(
        Object.entries(accounts).map(([field, value]) => [field, JSON.stringify(value)])
      ),
      _persist: JSON.stringify({ version, rehydrated: true }),
    }),
  });
const snapshot = () =>
  Array.from({ length: localStorage.length }, (_, index) => {
    const name = localStorage.key(index) ?? "";
    return [name, localStorage.getItem(name)];
  });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

it.each(["seedPhrases", "secretKeys"] as const)(
  "refuses a missing non-first %s entry before replacing an existing wallet",
  async field => {
    const accounts = mixed();
    if (field === "seedPhrases") {
      Reflect.deleteProperty(accounts.seedPhrases, "second");
    } else {
      Reflect.deleteProperty(accounts.secretKeys, laterKey.address.pkh);
    }
    localStorage.setItem("maroni:desktop:v1:accounts", "existing encrypted wallet");
    localStorage.setItem("maroni:desktop:v1:root", "existing settings");
    const before = snapshot();
    const restore = vi.fn<() => void>();
    await expect(
      (async () => {
        const staged = await prepareDesktopBackup(fileOf(accounts));
        await reloadWithBackup(staged, null, restore);
      })()
    ).rejects.toThrow("Invalid backup file.");
    expect(snapshot()).toEqual(before);
    expect(restore).not.toHaveBeenCalled();
  }
);

it.each([
  null,
  {},
  { iv: "", salt: "aa", data: "bb" },
  { iv: "not hex", salt: "aa", data: "bb" },
  { iv: "aa", salt: 3, data: "bb" },
])("rejects an unusable referenced encrypted credential %j", secret => {
  const accounts = mixed();
  const broken = { ...accounts, seedPhrases: { ...accounts.seedPhrases, second: secret } };
  expect(hasBackupAccountSecrets(broken)).toBe(false);
});

it("accepts mixed accounts and accepts Ledger/social backups without local credentials", async () => {
  const staged = await prepareDesktopBackup(fileOf(mixed()));
  expect(staged["persist:accounts"]).toBeDefined();
  await expect(
    prepareDesktopBackup(fileOf({ items: [ledger, social], defaultAccount: ledger }))
  ).resolves.toHaveProperty("persist:accounts");
});

it("validates after an earlier secret-key account has acquired its curve migration", async () => {
  const oldKey = { ...key };
  Reflect.deleteProperty(oldKey, "curve");
  const staged = await prepareDesktopBackup(
    fileOf({ items: [oldKey], secretKeys: { [key.address.pkh]: encryptedMnemonic1 } }, 1)
  );
  const fields: unknown = JSON.parse(staged["persist:accounts"] ?? "{}");
  if (
    typeof fields !== "object" ||
    fields === null ||
    !("items" in fields) ||
    typeof fields.items !== "string"
  ) {
    throw new Error("Expected a staged accounts record.");
  }
  const restoredItems: unknown = JSON.parse(fields.items);
  expect(restoredItems).toEqual([key]);
});

it("rejects a web backup with a missing non-first seed without changing stored data", async () => {
  const nonce = await unlockOrCreateUserNonce("synthetic backup key");
  const store = makeStore();
  const { persistor } = initializePersistence(store, nonce);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: "first",
      accounts: [first, second],
      encryptedMnemonic: encryptedMnemonic1,
    })
  );
  store.dispatch(accountsActions.setDefaultAccount());
  await persistor.flush();
  persistor.pause();
  const backup = {
    "maroni:persist:v1:accounts": localStorage.getItem("maroni:persist:v1:accounts"),
    "maroni:persist:v1:root": localStorage.getItem("maroni:persist:v1:root"),
    [WRAPPED_NONCE_KEY]: localStorage.getItem(WRAPPED_NONCE_KEY),
  };
  const before = snapshot();
  await expect(prepareWebBackup(backup, "synthetic backup key")).rejects.toThrow(
    "Invalid backup file."
  );
  expect(snapshot()).toEqual(before);
});

it("still refuses a web backup whose removed default account cannot unlock it", async () => {
  const nonce = await unlockOrCreateUserNonce("synthetic backup key");
  const store = makeStore();
  store.dispatch(accountsActions.addAccount(key));
  store.dispatch(
    accountsActions.addSecretKey({ pkh: key.address.pkh, encryptedSecretKey: encryptedMnemonic1 })
  );
  store.dispatch(accountsActions.setDefaultAccount());
  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: "first",
      accounts: [first],
      encryptedMnemonic: encryptedMnemonic1,
    })
  );
  store.dispatch(accountsActions.removeAccount(key));
  expect(store.getState().accounts.defaultAccount?.address.pkh).toBe(key.address.pkh);
  expect(store.getState().accounts.items).toEqual([first]);
  const { persistor } = initializePersistence(store, nonce);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  await persistor.flush();
  persistor.pause();
  const backup = {
    "maroni:persist:v1:accounts": localStorage.getItem("maroni:persist:v1:accounts"),
    "maroni:persist:v1:root": localStorage.getItem("maroni:persist:v1:root"),
    [WRAPPED_NONCE_KEY]: localStorage.getItem(WRAPPED_NONCE_KEY),
  };
  await expect(prepareWebBackup(backup, "synthetic backup key")).rejects.toThrow(
    "Invalid backup file."
  );
});

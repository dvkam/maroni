import {
  mockContractContact,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSocialAccount,
} from "@maroni/core";
import * as multisig from "@maroni/multisig";
import { EtherlinkMichelsonNetworks, MAINNET } from "@maroni/tezos";
import MockDate from "mockdate";

import {
  parseBackupFile,
  prepareDesktopBackup,
  prepareWebBackup,
  reloadWithBackup,
  useDownloadBackupFile,
} from "./backup";
import { VERSION } from "../migrations";
import { accountsActions } from "../slices";
import {
  type MaroniStore,
  initializePersistence,
  makePersistedStore,
  makeStore,
  persistStore,
} from "../store";
import { addTestAccounts, renderHook } from "../testUtils";
import { NONCE_NAME, unlockOrCreateUserNonce } from "../utils/localEncryptionKey";
import { PASSKEY_UNLOCK_KEY } from "../utils/passkeyUnlockStorage";

// A first login in a browser without a wallet: creates the nonce and stores it wrapped.
const startWebSession = async (key: string) => {
  sessionStorage.clear();
  return unlockOrCreateUserNonce(key);
};

// What the web client's backup download puts into the file.
const exportWebStorage = () => ({
  "maroni:persist:v1:accounts": localStorage.getItem("maroni:persist:v1:accounts") ?? "",
  "maroni:persist:v1:root": localStorage.getItem("maroni:persist:v1:root"),
  "maroni:nonce:v1": localStorage.getItem("maroni:nonce:v1"),
});

const invalidBackup = {
  invalid: "backup",
  "persist:accounts": "{}",
};

const originalWindowLocation = window.location;

beforeAll(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { reload: vi.fn() },
  });
});
afterAll(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalWindowLocation,
  });
});

const backup = {
  "persist:accounts":
    '{"items":"[{\\"curve\\":\\"ed25519\\",\\"derivationPath\\":\\"44\'/1729\'/0\'/0\'\\",\\"derivationPathPattern\\":\\"44\'/1729\'/?\'/0\'\\",\\"pk\\":\\"edpkuwYWCugiYG7nMnVUdopFmyc3sbMSiLqsJHTQgGtVhtSdLSw6HG\\",\\"address\\":{\\"type\\":\\"implicit\\",\\"pkh\\":\\"tz1UNer1ijeE9ndjzSszRduR3CzX49hoBUB3\\"},\\"seedFingerPrint\\":\\"5fd091e1\\",\\"label\\":\\"Restored account 0\\",\\"type\\":\\"mnemonic\\"},{\\"curve\\":\\"ed25519\\",\\"derivationPath\\":\\"44\'/1729\'/1\'/0\'\\",\\"derivationPathPattern\\":\\"44\'/1729\'/?\'/0\'\\",\\"pk\\":\\"edpkuDBhPULoNAoQbjDUo6pYdpY5o3DugXo1GAJVQGzGMGFyKUVcKN\\",\\"address\\":{\\"type\\":\\"implicit\\",\\"pkh\\":\\"tz1Te4MXuNYxyyuPqmAQdnKwkD8ZgSF9M7d6\\"},\\"seedFingerPrint\\":\\"5fd091e1\\",\\"label\\":\\"Restored account 1\\",\\"type\\":\\"mnemonic\\"},{\\"curve\\":\\"ed25519\\",\\"derivationPath\\":\\"44\'/1729\'/2\'/0\'\\",\\"derivationPathPattern\\":\\"44\'/1729\'/?\'/0\'\\",\\"pk\\":\\"edpktzYEtcJypEEhzZva7QPc8QcvBuKAsXSmTpR1wFPna3xWB48QDy\\",\\"address\\":{\\"type\\":\\"implicit\\",\\"pkh\\":\\"tz1g7Vk9dxDALJUp4w1UTnC41ssvRa7Q4XyS\\"},\\"seedFingerPrint\\":\\"5fd091e1\\",\\"label\\":\\"Restored account 2\\",\\"type\\":\\"mnemonic\\"},{\\"curve\\":\\"ed25519\\",\\"derivationPath\\":\\"44\'/1729\'/3\'/0\'\\",\\"derivationPathPattern\\":\\"44\'/1729\'/?\'/0\'\\",\\"pk\\":\\"edpkuU8mocvqi2qSB5BunXueNEqV46AU9JzTSno1Njr3h2Waa9kPGh\\",\\"address\\":{\\"type\\":\\"implicit\\",\\"pkh\\":\\"tz1MrbHXHu5dHwWKWsSxP3J57Td4a13T4v21Q\\"},\\"seedFingerPrint\\":\\"5fd091e1\\",\\"label\\":\\"htrthrh\\",\\"type\\":\\"mnemonic\\"},{\\"derivationPath\\":\\"44\'/1729\'/?\'/0\'\\",\\"curve\\":\\"ed25519\\",\\"type\\":\\"ledger\\",\\"pk\\":\\"sppk7ZrrFmeLtGyDchMcGGMv1SDYpNQeexqwem3F3RByWkyWdgAxpy5\\",\\"address\\":{\\"type\\":\\"implicit\\",\\"pkh\\":\\"tz2FMghcbuooCeh2yL6MnK33ywCDksD8x5Q1\\"},\\"label\\":\\"Bahador\\"},{\\"curve\\":\\"ed25519\\",\\"derivationPath\\":\\"44\'/1729\'/4\'/0\'\\",\\"derivationPathPattern\\":\\"44\'/1729\'/?\'/0\'\\",\\"pk\\":\\"edpkv2YM4m3B3X5hDBQUHXzjwSDuwn8yQBdwXk2QLpwTW7XMbJSunM\\",\\"address\\":{\\"type\\":\\"implicit\\",\\"pkh\\":\\"tz1hdGCexsPWGxbCFsPjqAuuJAP2cumXwMxz\\"},\\"seedFingerPrint\\":\\"5fd091e1\\",\\"label\\":\\"12asd\\",\\"type\\":\\"mnemonic\\"},{\\"curve\\":\\"ed25519\\",\\"derivationPath\\":\\"44\'/1729\'/0\'/0\'\\",\\"derivationPathPattern\\":\\"44\'/1729\'/?\'/0\'\\",\\"pk\\":\\"edpkvWu5C4wjmwKvbZu726N4h7SvqfTRaiamB6z8dTvd1qUnE6YQcP\\",\\"address\\":{\\"type\\":\\"implicit\\",\\"pkh\\":\\"tz1cEY5rPtqLMP3K1Bhs2RLfbCi5dpKvP3jL\\"},\\"seedFingerPrint\\":\\"fa3f3982\\",\\"label\\":\\"test\\",\\"type\\":\\"mnemonic\\"},{\\"curve\\":\\"ed25519\\",\\"derivationPath\\":\\"44\'/1729\'/0\'/0\'\\",\\"derivationPathPattern\\":\\"44\'/1729\'/?\'/0\'\\",\\"pk\\":\\"edpkvJ7tLYQXFK5hz1Avs3zgHteNqfhHgowMNgSbv7gk3LePxKvTm1\\",\\"address\\":{\\"type\\":\\"implicit\\",\\"pkh\\":\\"tz1erfq8SCXMhXW1JZe3n4HVUXqF22dVSLm4\\"},\\"seedFingerPrint\\":\\"2263e19b\\",\\"label\\":\\"test2\\",\\"type\\":\\"mnemonic\\"}]", "defaultAccount": "{\\"curve\\":\\"ed25519\\",\\"derivationPath\\":\\"44\'/1729\'/0\'/0\'\\",\\"derivationPathPattern\\":\\"44\'/1729\'/?\'/0\'\\",\\"pk\\":\\"edpkuwYWCugiYG7nMnVUdopFmyc3sbMSiLqsJHTQgGtVhtSdLSw6HG\\",\\"address\\":{\\"type\\":\\"implicit\\",\\"pkh\\":\\"tz1UNer1ijeE9ndjzSszRduR3CzX49hoBUB3\\"},\\"seedFingerPrint\\":\\"5fd091e1\\",\\"label\\":\\"Restored account 0\\",\\"type\\":\\"mnemonic\\"}"  , "seedPhrases":"{\\"5fd091e1\\":{\\"iv\\":\\"9c70b0a3f7aeefd5d73208f0\\",\\"salt\\":\\"4f571e4cfa08d48bd324a0905d964696b715eb23a6845aad499531d4619a89f3\\",\\"data\\":\\"135032f8496ab47cde9df5ea8592ef1058f82a5685fa6a5f9f0431216dedb52533cad4cf62c487eb7422273e3b28622207fd60cc61578f5d808e79113a88fee1ceba1f716bd7405cfc3436e9679fd1bdfa7fd2db7024f0ca65d7c6cc99f7a50f6fe7ecccb801382ffee890e631d6e674bafd12eec8788f332c3c2a3381bc932046ea3f980c0ed6fb85e70560baf5788b4857dd9b1c44240b9b16f8e794a6cbcc2d8de26bbfbd03cc\\"},\\"fa3f3982\\":{\\"iv\\":\\"ee844e48b9166d67411f74c3\\",\\"salt\\":\\"ada9d0a3e82581edeaee4470cd76aeb5484f0b447d92b412ec7c0adb457f493d\\",\\"data\\":\\"60b12fef59cfa410c074d628934c27ca092608e60ab1d8132b205d71a0f2761812207fa3548bdbebf7b2b971dc738d1aad7d06b465e5909d4ec775616cf2e2b7f24c6a1226a1ad34fa74310710bcec42bc42d7e73be4fdc4d58242aa365d8759691dfe800c54905586c122c24a1821e39b58f8375c9daa631e9d78030ad0d6805b6059dafffe3ff0bbe5ab5f42ea4b84e669d14ccabec80ecdde5e60a79266422ef64d7603c34bb73212\\"},\\"2263e19b\\":{\\"iv\\":\\"058a3553f5e2f1abbd0363f2\\",\\"salt\\":\\"399419874d06ec69ec9b8ca761772ed5400961f70139a31edaa95da2cd499990\\",\\"data\\":\\"b6816f2768d99e0dfc9565df1f1ec87ef1299ce00a843c111ef74db0ced475065e369b5b5f36baf1652c7b029f3afc40808ba85b47e1910b0e3b38c523c91d1914a3fb6099e752600d15217f652dc91d8d9be013da5557bcf539924429f82a6567dbe401c0452c277fb41ff0c438926aad7b6c48d388a0ab5ee1f905b28d79ff1f3af49b1749a08043025f508f4035e972f6ae11998afd462218\\"}}"}',
  "persist:root": "{}",
  user_requirements_nonce: "123123123",
};

let store: MaroniStore;
beforeEach(() => {
  store = makeStore();
});

describe("<RestoreBackupFile />", () => {
  it("shows error for wrong backup file format", async () => {
    await expect(prepareDesktopBackup(JSON.stringify(invalidBackup))).rejects.toThrow(
      "Invalid backup file."
    );
    await expect(prepareDesktopBackup("null")).rejects.toThrow("Invalid backup file.");
    await expect(
      prepareDesktopBackup(
        JSON.stringify({
          "persist:accounts": 123,
          "persist:root": "{}",
          user_requirements_nonce: "1",
        })
      )
    ).rejects.toThrow("Invalid backup file.");
  });

  describe("correctly restores backup", () => {
    it("prepares and restores a historical backup file", async () => {
      const staged = await prepareDesktopBackup(JSON.stringify(backup));
      await reloadWithBackup(staged, null);

      expect(localStorage.setItem).toHaveBeenCalledWith(
        "persist:accounts",
        staged["persist:accounts"]
      );
      expect(localStorage.setItem).toHaveBeenCalledWith("persist:root", staged["persist:root"]);
      expect(localStorage.setItem).toHaveBeenCalledWith(
        "user_requirements_nonce",
        backup.user_requirements_nonce
      );
      expect(window.location.reload).toHaveBeenCalledTimes(1);
    });

    it("keeps the historical account JSON when root settings and the nonce are absent", () => {
      const { backup: parsed, defaultAccount } = parseBackupFile(
        JSON.stringify({ "persist:accounts": backup["persist:accounts"] })
      );

      expect(parsed).toEqual({
        "persist:accounts": backup["persist:accounts"],
        "persist:root": null,
        user_requirements_nonce: null,
      });
      expect(defaultAccount).toEqual({ type: "mnemonic", seedFingerPrint: "5fd091e1" });
    });

    it("restores older desktop backups when a saved contact indexer is unreachable", async () => {
      const account = mockLedgerAccount(0);
      const retired = { ...MAINNET, name: "retired", tzktApiUrl: "https://retired.invalid" };
      const confirmed = mockContractContact(1, MAINNET.name);
      const unresolved = { ...mockContractContact(2, retired.name), network: undefined };
      const contacts = {
        [confirmed.pkh]: { ...confirmed, network: undefined },
        [unresolved.pkh]: unresolved,
      };
      const lookup = vi
        .spyOn(multisig, "getNetworksForContracts")
        .mockImplementation(async networks => {
          if (networks.some(network => network.name === retired.name)) {
            throw new Error("Indexer is offline");
          }
          return Promise.resolve(new Map([[confirmed.pkh, MAINNET.name]]));
        });
      const exported = {
        "persist:accounts": JSON.stringify({
          items: JSON.stringify([account]),
          _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
        }),
        "persist:root": JSON.stringify({
          contacts: JSON.stringify(contacts),
          assets: "{}",
          networks: JSON.stringify({
            current: MAINNET,
            available: [MAINNET, retired, ...EtherlinkMichelsonNetworks],
          }),
          _persist: JSON.stringify({ version: 5, rehydrated: true }),
        }),
      };

      try {
        const staged = await prepareDesktopBackup(JSON.stringify(exported));
        expect(lookup.mock.calls.map(([networks]) => networks)).toEqual([[MAINNET], [retired]]);
        await reloadWithBackup(staged, null);
        const nextStore = makePersistedStore();
        const nextPersistor = persistStore(nextStore);
        try {
          await vi.waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
          expect(nextStore.getState().accounts.items).toEqual([account]);
          expect(nextStore.getState().contacts).toEqual({
            [confirmed.pkh]: confirmed,
            [unresolved.pkh]: unresolved,
          });
        } finally {
          nextPersistor.pause();
        }
      } finally {
        lookup.mockRestore();
      }
    });

    it("prepares an encrypted web export that rehydrates at the next startup", async () => {
      const key = "test persistence key";
      const nonce = await startWebSession(key);
      const account = mockMnemonicAccount(0);
      const { persistor } = initializePersistence(store, nonce);
      await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
      store.dispatch(accountsActions.addAccount(account));
      store.dispatch(accountsActions.setDefaultAccount());
      const defaultAccount = store.getState().accounts.defaultAccount;
      await persistor.flush();
      persistor.pause();
      const exported = exportWebStorage();
      expect(exported["maroni:persist:v1:accounts"]).not.toBe("");
      // Nothing is left under the keys of the older layout.
      expect(localStorage.getItem("persist:accounts")).toBeNull();
      expect(localStorage.getItem(NONCE_NAME)).toBeNull();

      await expect(
        prepareWebBackup(
          {
            ...exported,
            "maroni:persist:v1:root": JSON.stringify({ contacts: "unreadable ciphertext" }),
          },
          key
        )
      ).rejects.toThrow("Invalid backup file.");
      await expect(prepareWebBackup(exported, "another key")).rejects.toThrow(
        "Invalid backup file."
      );

      const staged = await prepareWebBackup(exported, key);
      await reloadWithBackup(staged.backup, persistor);
      const nextStore = makeStore();
      const { persistor: nextPersistor } = initializePersistence(nextStore, staged.nonce);
      try {
        await vi.waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
        expect(nextStore.getState().accounts.items).toEqual([account]);
        expect(nextStore.getState().accounts.defaultAccount).toEqual(defaultAccount);
      } finally {
        nextPersistor.pause();
      }
    });

    it("round-trips social accounts with and without a key backup time through a web export", async () => {
      const key = "test persistence key";
      const nonce = await startWebSession(key);
      const social = mockSocialAccount(0, "backed-up@example.com");
      const backedUp = { ...social, backedUpAt: "2026-12-09T10:00:00.000Z" };
      const notBackedUp = mockSocialAccount(1, "not-backed-up@example.com", "reddit");
      const { persistor } = initializePersistence(store, nonce);
      await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
      store.dispatch(accountsActions.addAccount(notBackedUp));
      store.dispatch(accountsActions.addAccount(social));
      store.dispatch(accountsActions.setDefaultAccount());
      store.dispatch(
        accountsActions.setBackedUpAt({
          pkh: backedUp.address.pkh,
          backedUpAt: backedUp.backedUpAt,
        })
      );
      await persistor.flush();
      persistor.pause();
      const exported = exportWebStorage();

      const staged = await prepareWebBackup(exported, key);
      await reloadWithBackup(staged.backup, persistor);
      const nextStore = makeStore();
      const { persistor: nextPersistor } = initializePersistence(nextStore, staged.nonce);
      try {
        await vi.waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
        expect(nextStore.getState().accounts.items).toEqual([notBackedUp, backedUp]);
        expect(nextStore.getState().accounts.items[0]).not.toHaveProperty("backedUpAt");
      } finally {
        nextPersistor.pause();
      }
    });

    it.each([
      ["without a key backup time", mockSocialAccount(0)],
      [
        "with a key backup time",
        { ...mockSocialAccount(0), backedUpAt: "2026-12-09T10:00:00.000Z" },
      ],
    ])("restores a desktop backup with a social account %s", async (_, account) => {
      const exported = {
        "persist:accounts": JSON.stringify({
          items: JSON.stringify([account]),
          _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
        }),
      };

      const staged = await prepareDesktopBackup(JSON.stringify(exported));
      await reloadWithBackup(staged, null);
      const nextStore = makePersistedStore();
      const nextPersistor = persistStore(nextStore);
      try {
        await vi.waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
        expect(nextStore.getState().accounts.items).toEqual([account]);
      } finally {
        nextPersistor.pause();
      }
    });

    it("rejects a social account whose key backup time is not a string", async () => {
      const exported = {
        "persist:accounts": JSON.stringify({
          items: JSON.stringify([{ ...mockSocialAccount(0), backedUpAt: 1765274400000 }]),
          _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
        }),
      };

      await expect(prepareDesktopBackup(JSON.stringify(exported))).rejects.toThrow(
        "Invalid backup file."
      );
    });

    it("round-trips a social account's sign-in identity through a web export, unencrypted nowhere", async () => {
      const key = "test persistence key";
      const nonce = await startWebSession(key);
      const renamed = {
        ...mockSocialAccount(0, "Main"),
        signInIdentity: "dana.private@example.com",
      };
      const withoutIdentity = mockSocialAccount(1, "Tips", "reddit");
      const { persistor } = initializePersistence(store, nonce);
      await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
      store.dispatch(accountsActions.addAccount(renamed));
      store.dispatch(accountsActions.addAccount(withoutIdentity));
      store.dispatch(accountsActions.setDefaultAccount());
      await persistor.flush();
      persistor.pause();
      const exported = exportWebStorage();
      // Items are encrypted; the unencrypted default account must not leak the email.
      expect(exported["maroni:persist:v1:accounts"]).not.toContain("dana.private");

      const staged = await prepareWebBackup(exported, key);
      await reloadWithBackup(staged.backup, persistor);
      const nextStore = makeStore();
      const { persistor: nextPersistor } = initializePersistence(nextStore, staged.nonce);
      try {
        await vi.waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
        expect(nextStore.getState().accounts.items).toEqual([renamed, withoutIdentity]);
      } finally {
        nextPersistor.pause();
      }
    });

    it.each([
      [
        "with a sign-in identity",
        { ...mockSocialAccount(0, "Main"), signInIdentity: "dana@example.com" },
      ],
      ["without one and a renamed label", mockSocialAccount(0, "Main")],
    ])("restores a current desktop backup with a social account %s", async (_, account) => {
      const exported = {
        "persist:accounts": JSON.stringify({
          items: JSON.stringify([account]),
          _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
        }),
      };

      const staged = await prepareDesktopBackup(JSON.stringify(exported));
      await reloadWithBackup(staged, null);
      const nextStore = makePersistedStore();
      const nextPersistor = persistStore(nextStore);
      try {
        await vi.waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
        expect(nextStore.getState().accounts.items).toEqual([account]);
      } finally {
        nextPersistor.pause();
      }
    });

    it("restores a backup made before the identity existed and recovers it from an email label", async () => {
      const unrenamed = mockSocialAccount(0, "dana.k@example.com");
      const renamed = mockSocialAccount(1, "Main");
      const exported = {
        "persist:accounts": JSON.stringify({
          items: JSON.stringify([unrenamed, renamed]),
          _persist: JSON.stringify({ version: 12, rehydrated: true }),
        }),
      };

      const staged = await prepareDesktopBackup(JSON.stringify(exported));
      await reloadWithBackup(staged, null);
      const nextStore = makePersistedStore();
      const nextPersistor = persistStore(nextStore);
      try {
        await vi.waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
        expect(nextStore.getState().accounts.items).toEqual([
          { ...unrenamed, signInIdentity: "dana.k@example.com" },
          renamed,
        ]);
      } finally {
        nextPersistor.pause();
      }
    });

    it("rejects a social account whose sign-in identity is not a string", async () => {
      const exported = {
        "persist:accounts": JSON.stringify({
          items: JSON.stringify([{ ...mockSocialAccount(0), signInIdentity: { email: "x@y.z" } }]),
          _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
        }),
      };

      await expect(prepareDesktopBackup(JSON.stringify(exported))).rejects.toThrow(
        "Invalid backup file."
      );
    });

    it("restores the original wallet and resumes persistence when reload fails", async () => {
      localStorage.setItem("persist:accounts", "original accounts");
      localStorage.setItem("persist:root", "original settings");
      localStorage.setItem("user_requirements_nonce", "original nonce");
      const persistor = { pause: vi.fn(), flush: vi.fn().mockResolvedValue([]), persist: vi.fn() };

      // A web wallet in the current layout is put back as well.
      localStorage.setItem("maroni:persist:v1:accounts", "original web accounts");
      localStorage.setItem("maroni:nonce:v1", "original wrapped nonce");

      await expect(
        reloadWithBackup(backup, persistor, () => {
          throw new Error("Reload failed");
        })
      ).rejects.toThrow("Reload failed");

      expect(persistor.persist).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem("persist:accounts")).toBe("original accounts");
      expect(localStorage.getItem("persist:root")).toBe("original settings");
      expect(localStorage.getItem("user_requirements_nonce")).toBe("original nonce");
      expect(localStorage.getItem("maroni:persist:v1:accounts")).toBe("original web accounts");
      expect(localStorage.getItem("maroni:nonce:v1")).toBe("original wrapped nonce");
    });
  });

  describe("passkey unlock", () => {
    it("is turned off by restoring a backup, whose key it does not open", async () => {
      localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key of the wallet before");
      const staged = await prepareDesktopBackup(JSON.stringify(backup));

      await reloadWithBackup(staged, null);

      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
      expect(window.location.reload).toHaveBeenCalledTimes(1);
    });

    it("tells the passkey manager that the removed passkey is no longer used", async () => {
      const signalUnknownCredential = vi.fn();
      vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential });
      localStorage.setItem(PASSKEY_UNLOCK_KEY, JSON.stringify({ v: 1, credentialId: "AAECAw" }));
      const staged = await prepareDesktopBackup(JSON.stringify(backup));

      try {
        await reloadWithBackup(staged, null);
      } finally {
        vi.unstubAllGlobals();
      }

      expect(signalUnknownCredential).toHaveBeenCalledTimes(1);
    });

    it("stays off when the reload fails after the backup was written", async () => {
      localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
      const persistor = { pause: vi.fn(), flush: vi.fn().mockResolvedValue([]), persist: vi.fn() };

      await expect(
        reloadWithBackup(backup, persistor, () => {
          throw new Error("Reload failed");
        })
      ).rejects.toThrow("Reload failed");

      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    });

    it("stays on when a write fails and the old wallet, which it fits, is put back", async () => {
      localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
      const setItem = vi.spyOn(localStorage, "setItem").mockImplementationOnce(() => {
        throw new Error("Quota exceeded");
      });
      const persistor = { pause: vi.fn(), flush: vi.fn().mockResolvedValue([]), persist: vi.fn() };

      try {
        await expect(reloadWithBackup(backup, persistor)).rejects.toThrow("Quota exceeded");
      } finally {
        setItem.mockRestore();
      }

      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBe("sealed key");
      expect(window.location.reload).not.toHaveBeenCalled();
    });
  });
});

describe("useDownloadBackupFile", () => {
  MockDate.set("2025-02-28T02:05:01.000Z");
  const mockAccounts = [
    mockMnemonicAccount(0, { isVerified: true }),
    mockMnemonicAccount(1, { isVerified: false }),
    mockMnemonicAccount(2, { isVerified: true }),
    mockSocialAccount(3),
    mockLedgerAccount(4),
  ];

  beforeEach(() => {
    store = makeStore();
    addTestAccounts(store, mockAccounts);
  });

  it("fetches an encrypted state backup", () => {
    const linkMock = document.createElement("a");
    vi.spyOn(linkMock, "click").mockImplementation(() => {});

    localStorage.setItem("persist:accounts", backup["persist:accounts"]);
    localStorage.setItem("persist:root", backup["persist:root"]);
    localStorage.setItem("user_requirements_nonce", backup.user_requirements_nonce);

    const {
      result: { current: downloadBackupFile },
    } = renderHook(() => useDownloadBackupFile(), {
      store,
    });

    vi.spyOn(document, "createElement").mockReturnValueOnce(linkMock);

    downloadBackupFile();

    expect(linkMock.download).toEqual("MaroniBackup_2025-02-28.json");
    expect(linkMock.click).toHaveBeenCalledTimes(1);

    const href: string = linkMock.href;
    expect(href.startsWith("data:text/json;charset=utf-8,")).toBe(true);
    const data: unknown = JSON.parse(
      decodeURIComponent(href.replace("data:text/json;charset=utf-8,", ""))
    );

    expect(data).toEqual(backup);
  });

  it("never puts passkey unlock into the file", () => {
    const linkMock = document.createElement("a");
    vi.spyOn(linkMock, "click").mockImplementation(() => {});
    localStorage.setItem("maroni:persist:v1:accounts", backup["persist:accounts"]);
    localStorage.setItem("maroni:nonce:v1", "wrapped nonce");
    localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
    const {
      result: { current: downloadBackupFile },
    } = renderHook(() => useDownloadBackupFile(), { store });
    vi.spyOn(document, "createElement").mockReturnValueOnce(linkMock);

    downloadBackupFile();

    const file = decodeURIComponent(linkMock.href.replace("data:text/json;charset=utf-8,", ""));
    expect(file).toContain("maroni:nonce:v1");
    expect(file).not.toContain(PASSKEY_UNLOCK_KEY);
    expect(file).not.toContain("sealed key");
  });
});

import {
  mockContractContact,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSocialAccount,
} from "@maroni/core";
import * as multisig from "@maroni/multisig";
import { EtherlinkMichelsonNetworks, MAINNET } from "@maroni/tezos";
import MockDate from "mockdate";
import { encryptedMnemonic1 } from "@maroni/test-utils";

import {
  WrongPasswordError,
  createMemoryAttemptStorage,
  derivePasswordBasedKeyV2,
  isDecryptionError,
} from "@maroni/crypto";
import encryptedFixture from "@maroni/test-utils/backups/EncryptedBackupV1.json";
import webLayoutFixture from "@maroni/test-utils/backups/backup.json";
import v21Fixture from "@maroni/test-utils/backups/V21Backup.json";
import v2Fixture from "@maroni/test-utils/backups/V2Backup.json";

import {
  parseBackupFile,
  prepareDesktopBackup,
  prepareWebBackup,
  reloadWithBackup,
  useDownloadBackupFile,
} from "./backup";
import {
  type EncryptedBackupFile,
  decryptBackupFile,
  encryptBackupFile,
  readBackupFile,
} from "./encryptedBackupFile";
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
import { configurePasswordAttemptStorage } from "../utils/passwordAttempts";

// Each key derivation is 600k PBKDF2 iterations; several of them exceed the default on CI runners.
vi.setConfig({ hookTimeout: 30_000, testTimeout: 30_000 });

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
      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint: account.seedFingerPrint,
          accounts: [account],
          encryptedMnemonic: encryptedMnemonic1,
        })
      );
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

// The text of the file a download saves, and its name.
const downloaded = async (download: () => unknown) => {
  const link = document.createElement("a");
  vi.spyOn(link, "click").mockImplementation(() => {});
  vi.spyOn(document, "createElement").mockReturnValueOnce(link);
  await download();
  expect(link.click).toHaveBeenCalledTimes(1);
  expect(link.href.startsWith("data:text/json;charset=utf-8,")).toBe(true);
  return {
    name: link.download,
    text: decodeURIComponent(link.href.replace("data:text/json;charset=utf-8,", "")),
  };
};

const storeDesktopWallet = () => {
  localStorage.setItem("persist:accounts", backup["persist:accounts"]);
  localStorage.setItem("persist:root", backup["persist:root"]);
  localStorage.setItem("user_requirements_nonce", backup.user_requirements_nonce);
};

// The plain file as it has always been written: the three storage entries, in this order.
const plainText = () =>
  JSON.stringify({
    "persist:accounts": backup["persist:accounts"],
    "persist:root": backup["persist:root"],
    user_requirements_nonce: backup.user_requirements_nonce,
  });

// The envelope of the text of an encrypted backup file.
const encryptedFileOf = (text: string): EncryptedBackupFile => {
  const content = readBackupFile(text);
  if (!content.encrypted) {
    throw new Error("Expected an encrypted file");
  }
  return content.file;
};

const encryptedFile = async (text: string, password: string) =>
  encryptedFileOf(await encryptBackupFile(text, password));

const fixtureFile = () => encryptedFileOf(JSON.stringify(encryptedFixture));

const hex = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(new Uint8Array(bytes)).toString("hex");

// An encrypted backup file as encryptBackupFile writes it, with the key derived in another number
// of iterations, as a version with a higher count would write it.
const encryptedFileAtIterations = async (iterations: number, text: string, password: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derivePasswordBasedKeyV2(password, salt, iterations);
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode("maroni-backup/1") },
    key,
    new TextEncoder().encode(text)
  );
  return encryptedFileOf(
    JSON.stringify({
      format: "maroni-backup",
      version: 1,
      kdf: { name: "PBKDF2-SHA256", iterations },
      salt: hex(salt),
      iv: hex(iv),
      data: hex(data),
    })
  );
};

// What the password field says when the file did not decrypt.
const WRONG_OR_DAMAGED = "Wrong password, or the file is damaged.";

// The error a call ends in.
const failureOf = async (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error("Expected a failure");
    },
    (error: unknown) => error
  );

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

  it("without a password, saves the plain file byte for byte as before (web)", async () => {
    storeDesktopWallet();
    const { result } = renderHook(() => useDownloadBackupFile(), { store });

    const file = await downloaded(() => result.current());

    expect(file).toEqual({ name: "MaroniBackup_2025-02-28.json", text: plainText() });
  });

  it("with a password, saves the plain file encrypted as a whole, under the same name", async () => {
    storeDesktopWallet();
    const { result } = renderHook(() => useDownloadBackupFile({ encrypted: true }), { store });

    const file = await downloaded(async () => result.current("file password"));

    expect(file.name).toBe("MaroniBackup_2025-02-28.json");
    const envelope = encryptedFileOf(file.text);
    // The envelope's fields and nothing else.
    expect(file.text).toBe(JSON.stringify(envelope));
    expect(envelope).toMatchObject({
      format: "maroni-backup",
      version: 1,
      kdf: { name: "PBKDF2-SHA256", iterations: 600_000 },
    });
    expect(envelope.salt).toMatch(/^[0-9a-f]{64}$/);
    expect(envelope.iv).toMatch(/^[0-9a-f]{24}$/);
    expect(envelope.data).toMatch(/^[0-9a-f]+$/);
    // Nothing of the wallet can be read from the file: no storage key, account name or address.
    for (const plain of [
      "persist:accounts",
      "Restored account 0",
      "htrthrh",
      "tz1UNer1ijeE9ndjzSszRduR3CzX49hoBUB3",
      "edpkuwYWCugiYG7nMnVUdopFmyc3sbMSiLqsJHTQgGtVhtSdLSw6HG",
      "5fd091e1",
      "seedPhrases",
      "file password",
    ]) {
      expect(file.text).not.toContain(plain);
    }

    await expect(decryptBackupFile(envelope, "file password")).resolves.toBe(plainText());
  });

  it("keeps the password nowhere once the file is saved", async () => {
    storeDesktopWallet();
    const log = vi.spyOn(console, "log");
    const { result } = renderHook(() => useDownloadBackupFile({ encrypted: true }), { store });

    await downloaded(async () => result.current("a password kept nowhere"));

    const stored = [localStorage, sessionStorage].flatMap(storage =>
      Array.from({ length: storage.length }, (_, index) => {
        const key = storage.key(index) ?? "";
        return `${key}=${storage.getItem(key) ?? ""}`;
      })
    );
    expect(stored.join("\n")).not.toContain("a password kept nowhere");
    expect(JSON.stringify(log.mock.calls)).not.toContain("a password kept nowhere");
  });
});

describe("encrypted backup files", () => {
  // The password the fixture file, made by this code at the time, was saved with.
  const FIXTURE_PASSWORD = "fixture backup password";

  describe("telling them from plain files", () => {
    it.each([
      ["a file saved before encryption", JSON.stringify(backup)],
      ["a file without root settings or nonce", JSON.stringify({ "persist:accounts": "{}" })],
      ["a file of the old desktop app, with its version field", JSON.stringify(v2Fixture)],
      ["an older web file", JSON.stringify(webLayoutFixture)],
      ["a file of encrypted data without a format", JSON.stringify(v21Fixture)],
      ["a JSON array", "[]"],
      ["JSON that is not an object", "null"],
      ["text that is not JSON", "not json"],
    ])("reads %s as a plain file, as it was read before", (_, text) => {
      expect(readBackupFile(text)).toEqual({ encrypted: false, text });
    });

    it("reads a file this code encrypted, and the fixture an earlier version encrypted, as encrypted", async () => {
      const file = await encryptedFile(JSON.stringify(backup), "file password");

      expect(file).toMatchObject({ format: "maroni-backup", version: 1 });
      expect(fixtureFile()).toMatchObject({
        format: "maroni-backup",
        version: 1,
        kdf: { name: "PBKDF2-SHA256", iterations: 600_000 },
      });
    });

    it("never restores an encrypted file as a plain one", async () => {
      const text = await encryptBackupFile(JSON.stringify(backup), "file password");

      await expect(prepareDesktopBackup(text)).rejects.toThrow("Invalid backup file.");
      expect(() => parseBackupFile(text)).toThrow("Invalid backup file.");
    });

    it.each([
      ["another format", { format: "another-backup" }],
      ["a later version", { version: 2 }],
      ["a version as text", { version: "1" }],
      ["another key derivation", { kdf: { name: "scrypt", iterations: 600_000 } }],
      [
        "fewer iterations than the floor of 600,000",
        { kdf: { name: "PBKDF2-SHA256", iterations: 599_999 } },
      ],
      ["more iterations than allowed", { kdf: { name: "PBKDF2-SHA256", iterations: 10_000_001 } }],
      ["iterations as text", { kdf: { name: "PBKDF2-SHA256", iterations: "600000" } }],
      ["no key derivation", { kdf: null }],
      ["a salt that is not hex", { salt: "not hex" }],
      ["no IV", { iv: undefined }],
      ["data that is not text", { data: 42 }],
    ])("refuses a file with %s as an invalid backup file", (_, fields) => {
      const text = JSON.stringify({ ...encryptedFixture, ...fields });

      expect(() => readBackupFile(text)).toThrow("Invalid backup file.");
    });

    it("refuses a plain file that names a format", () => {
      expect(() => readBackupFile(JSON.stringify({ ...backup, format: "maroni-backup" }))).toThrow(
        "Invalid backup file."
      );
    });
  });

  describe("restoring", () => {
    let attempts: ReturnType<typeof createMemoryAttemptStorage>;

    beforeEach(() => {
      attempts = createMemoryAttemptStorage();
      configurePasswordAttemptStorage(attempts);
    });

    it("restores the wallet from the fixture an earlier version saved, with its password", async () => {
      const text = await decryptBackupFile(fixtureFile(), FIXTURE_PASSWORD);
      const staged = await prepareDesktopBackup(text);
      await reloadWithBackup(staged, null);

      const nextStore = makePersistedStore();
      const nextPersistor = persistStore(nextStore);
      try {
        await vi.waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
        expect(nextStore.getState().accounts.items.map(account => account.address.pkh)).toEqual([
          "tz1UNer1ijeE9ndjzSszRduR3CzX49hoBUB3",
          "tz2FMghcbuooCeh2yL6MnK33ywCDksD8x5Q1",
        ]);
        expect(nextStore.getState().accounts.items[0]?.label).toBe("Restored account 0");
        expect(localStorage.getItem("user_requirements_nonce")).toBe("123123123");
      } finally {
        nextPersistor.pause();
      }
      expect(window.location.reload).toHaveBeenCalledTimes(1);
    });

    it("restores what it encrypted, like the plain file it holds", async () => {
      const file = await encryptedFile(JSON.stringify(backup), "file password");

      const staged = await prepareDesktopBackup(await decryptBackupFile(file, "file password"));

      expect(staged).toEqual(await prepareDesktopBackup(JSON.stringify(backup)));
    });

    it("says a wrong password is wrong, without counting it or touching storage", async () => {
      const counted = { failedCount: 2, lockedUntilMs: null };
      await attempts.write(counted);
      localStorage.setItem("persist:accounts", "original accounts");
      const file = fixtureFile();

      for (let attempt = 0; attempt < 4; attempt++) {
        const failure = await failureOf(decryptBackupFile(file, "not the file password"));
        expect(failure).toBeInstanceOf(WrongPasswordError);
        expect(failure).toMatchObject({ message: WRONG_OR_DAMAGED, retryAtMs: null });
        expect(failure instanceof Error && isDecryptionError(failure.cause)).toBe(true);
      }

      await expect(attempts.read()).resolves.toEqual(counted);
      expect(localStorage.getItem("persist:accounts")).toBe("original accounts");
      expect(window.location.reload).not.toHaveBeenCalled();
    });

    it("is checked while the wallet stored here waits, and leaves its wait alone", async () => {
      const locked = { failedCount: 5, lockedUntilMs: Date.now() + 5 * 60_000 };
      await attempts.write(locked);

      await expect(decryptBackupFile(fixtureFile(), FIXTURE_PASSWORD)).resolves.toContain(
        "persist:accounts"
      );
      await expect(attempts.read()).resolves.toEqual(locked);
    });

    it.each([
      [
        "a changed byte",
        (data: string) => `${data.slice(0, -2)}${data.endsWith("00") ? "01" : "00"}`,
      ],
      ["the end cut off", (data: string) => data.slice(0, -32)],
    ])(
      "says that a file with %s in its ciphertext may be damaged, as it cannot tell that from a wrong password",
      async (_, damage) => {
        const file = fixtureFile();

        const failure = await failureOf(
          decryptBackupFile({ ...file, data: damage(file.data) }, FIXTURE_PASSWORD)
        );

        expect(failure).toBeInstanceOf(WrongPasswordError);
        expect(failure).toMatchObject({ message: WRONG_OR_DAMAGED });
      }
    );

    it("restores a file saved with another iteration count within the bounds, as a later version may save it", async () => {
      const file = await encryptedFileAtIterations(700_000, plainText(), "file password");
      expect(file.kdf.iterations).toBe(700_000);

      await expect(decryptBackupFile(file, "file password")).resolves.toBe(plainText());
    });

    it("refuses a file saved with fewer iterations than the floor, before trying the password", async () => {
      const file = await encryptedFileAtIterations(700_000, plainText(), "file password");
      const text = JSON.stringify({ ...file, kdf: { ...file.kdf, iterations: 599_999 } });

      expect(() => readBackupFile(text)).toThrow("Invalid backup file.");
    });

    it("says a file of the right form but the wrong sizes is invalid, not that the password is wrong", async () => {
      const failure = await failureOf(
        decryptBackupFile({ ...fixtureFile(), salt: "00".repeat(16) }, FIXTURE_PASSWORD)
      );

      expect(failure).not.toBeInstanceOf(WrongPasswordError);
      expect(failure).toMatchObject({ message: "Invalid backup file." });
    });
  });
});

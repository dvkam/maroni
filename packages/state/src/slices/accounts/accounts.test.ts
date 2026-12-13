import {
  type MnemonicAccount,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";
import { type EncryptedData, type IteratedEncryptedData } from "@maroni/crypto";

import { accountsActions } from "./accounts";
import { type MaroniStore, makeStore } from "../../store";
import { addTestAccount } from "../../testUtils";

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

describe("accountsSlice", () => {
  test("store should initialize with empty state", () => {
    expect(store.getState().accounts).toEqual({
      items: [],
      seedPhrases: {},
      secretKeys: {},
      password: "",
      alerts: {
        isSocialLoginWarningShown: false,
        isExtensionsWarningShown: false,
      },
    });
  });

  describe("removeMnemonicAndAccounts", () => {
    it("deletes seedphrases and all derived accounts", () => {
      const mockEnc1: EncryptedData = { iv: "iv1", salt: "salt1", data: "data1" };
      const mockEnc2: EncryptedData = { iv: "iv2", salt: "salt2", data: "data2" };
      const account1 = mockMnemonicAccount(1, { seedFingerPrint: "mockPrint1" });
      const account3 = mockMnemonicAccount(3, { seedFingerPrint: "mockPrint1" });
      const account2 = mockMnemonicAccount(2, { seedFingerPrint: "mockPrint2" });
      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint: "mockPrint1",
          accounts: [account1, account3],
          encryptedMnemonic: mockEnc1,
        })
      );

      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint: "mockPrint2",
          accounts: [account2],
          encryptedMnemonic: mockEnc2,
        })
      );

      expect(store.getState().accounts).toEqual({
        items: [account1, account3, account2],
        seedPhrases: { mockPrint1: mockEnc1, mockPrint2: mockEnc2 },
        secretKeys: {},
        password: "",
        alerts: {
          isSocialLoginWarningShown: false,
          isExtensionsWarningShown: false,
        },
      });

      store.dispatch(accountsActions.removeMnemonicAndAccounts({ fingerPrint: "mockPrint1" }));

      expect(store.getState().accounts).toEqual({
        items: [account2],
        seedPhrases: { mockPrint2: mockEnc2 },
        secretKeys: {},
        password: "",
        alerts: {
          isSocialLoginWarningShown: false,
          isExtensionsWarningShown: false,
        },
      });
    });
  });

  describe("removeNonMnemonicAccounts", () => {
    const mnemonic = mockMnemonicAccount(0);
    const social1 = mockSocialAccount(1);
    const social2 = mockSocialAccount(2);
    const ledger = mockLedgerAccount(3);
    const secretKey1 = mockSecretKeyAccount(4);
    const secretKey2 = mockSecretKeyAccount(5);

    beforeEach(() => {
      addTestAccount(store, mnemonic);
      addTestAccount(store, social1);
      addTestAccount(store, social2);
      addTestAccount(store, ledger);
      addTestAccount(store, secretKey1);
      addTestAccount(store, secretKey2);
      store.dispatch(
        accountsActions.addSecretKey({
          pkh: secretKey1.address.pkh,
          encryptedSecretKey: { iv: "iv1", salt: "salt1", data: "encryptedSecretKey1" },
        })
      );
      store.dispatch(
        accountsActions.addSecretKey({
          pkh: secretKey2.address.pkh,
          encryptedSecretKey: { iv: "iv2", salt: "salt2", data: "encryptedSecretKey2" },
        })
      );
    });

    it("does nothing for mnemonic account", () => {
      store.dispatch(
        accountsActions.removeNonMnemonicAccounts({
          accountType: "mnemonic",
        })
      );
      expect(store.getState().accounts.items).toHaveLength(6);
      expect(Object.keys(store.getState().accounts.secretKeys)).toHaveLength(2);
    });

    it("should remove ledger account", () => {
      store.dispatch(
        accountsActions.removeNonMnemonicAccounts({
          accountType: "ledger",
        })
      );
      expect(store.getState().accounts.items).toEqual([
        mnemonic,
        social1,
        social2,
        secretKey1,
        secretKey2,
      ]);
      expect(Object.keys(store.getState().accounts.secretKeys)).toHaveLength(2);
    });

    it("removes multiple secret key accounts & stored secret keys", () => {
      store.dispatch(
        accountsActions.removeNonMnemonicAccounts({
          accountType: "secret_key",
        })
      );
      expect(store.getState().accounts.items).toEqual([mnemonic, social1, social2, ledger]);
      expect(store.getState().accounts.secretKeys).toEqual({});
    });

    it("should remove multiple social accounts", () => {
      store.dispatch(
        accountsActions.removeNonMnemonicAccounts({
          accountType: "social",
        })
      );
      expect(store.getState().accounts.items).toEqual([mnemonic, ledger, secretKey1, secretKey2]);
      expect(Object.keys(store.getState().accounts.secretKeys)).toHaveLength(2);
    });
  });

  describe("removeAccount", () => {
    const mnemonic = mockMnemonicAccount(0);
    const social1 = mockSocialAccount(1);
    const social2 = mockSocialAccount(2);
    const ledger = mockLedgerAccount(3);
    const secretKey = mockSecretKeyAccount(4);

    beforeEach(() => {
      addTestAccount(store, mnemonic);
      addTestAccount(store, social1);
      addTestAccount(store, social2);
      addTestAccount(store, ledger);
      addTestAccount(store, secretKey);
    });

    const accounts = [social1, social2, ledger, secretKey];

    it.each(accounts)("removes $type account", account => {
      store.dispatch(accountsActions.removeAccount(account));

      const remainingAccounts = accounts.filter(acc => acc.address.pkh !== account.address.pkh);
      expect(store.getState().accounts.items).toEqual([mnemonic, ...remainingAccounts]);
    });

    it("removes secret key on removing secret key account", () => {
      const secretKeyAccount2 = mockSecretKeyAccount(5);
      const encryptedKey1: EncryptedData = { iv: "iv1", salt: "salt1", data: "encryptedSecretKey" };
      const encryptedKey2: EncryptedData = {
        iv: "iv2",
        salt: "salt2",
        data: "encryptedSecretKey2",
      };
      store.dispatch(
        accountsActions.addSecretKey({
          pkh: secretKey.address.pkh,
          encryptedSecretKey: encryptedKey1,
        })
      );
      store.dispatch(
        accountsActions.addSecretKey({
          pkh: secretKeyAccount2.address.pkh,
          encryptedSecretKey: encryptedKey2,
        })
      );

      store.dispatch(accountsActions.removeAccount(secretKey));

      expect(store.getState().accounts.items).toEqual([mnemonic, social1, social2, ledger]);
      expect(store.getState().accounts.secretKeys).toEqual({
        [secretKeyAccount2.address.pkh]: encryptedKey2,
      });
    });
  });

  describe("addMnemonicAccounts", () => {
    it("adds mnemonic accounts & encrypted seedphrase to storage", () => {
      const seedFingerprint = "mockPrint1";
      const mockEncrypted: EncryptedData = { iv: "iv", salt: "salt", data: "encrypted" };
      const restoredAccounts: MnemonicAccount[] = [
        mockMnemonicAccount(1, { seedFingerPrint: "mockPrint1" }),
        mockMnemonicAccount(3, { seedFingerPrint: "mockPrint1" }),
      ];

      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint,
          accounts: restoredAccounts,
          encryptedMnemonic: mockEncrypted,
        })
      );

      expect(store.getState().accounts.items).toEqual(restoredAccounts);
      expect(store.getState().accounts.seedPhrases).toEqual({
        [seedFingerprint]: mockEncrypted,
      });
    });
  });

  describe("rename account", () => {
    const mnemonic1 = mockMnemonicAccount(1);
    const mnemonic2 = mockMnemonicAccount(2);
    const social = mockSocialAccount(3);
    const ledger = mockLedgerAccount(4);

    beforeEach(() => {
      addTestAccount(store, mnemonic1);
      addTestAccount(store, mnemonic2);
      addTestAccount(store, social);
      addTestAccount(store, ledger);
    });

    it("throws when the new name is empty", () => {
      expect(() =>
        store.dispatch(accountsActions.renameAccount({ account: mnemonic1, newName: "" }))
      ).toThrow("Cannot rename account to an empty name.");
    });

    it("throws when the new name is used by other implicit account", () => {
      expect(() =>
        store.dispatch(accountsActions.renameAccount({ account: mnemonic1, newName: social.label }))
      ).toThrow(
        "Cannot rename account tz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf to Account 4 since the name already exists."
      );
    });

    it("doesn't do anything for non existing account", () => {
      expect(store.getState().accounts.items).toEqual([mnemonic1, mnemonic2, social, ledger]);
      store.dispatch(
        accountsActions.renameAccount({
          account: { ...mnemonic1, label: "non existing account" },
          newName: "new name",
        })
      );
      expect(store.getState().accounts.items).toEqual([mnemonic1, mnemonic2, social, ledger]);
    });

    it("renames mnemonic account", () => {
      store.dispatch(
        accountsActions.renameAccount({ account: mnemonic2, newName: "new mnemonic2 label" })
      );
      expect(
        store.getState().accounts.items.find(account => account.label === mnemonic2.label)
      ).toBeUndefined();
      expect(
        store.getState().accounts.items.find(account => account.label === "new mnemonic2 label")
      ).toEqual({ ...mnemonic2, label: "new mnemonic2 label" });
    });

    it("renames social account", () => {
      store.dispatch(
        accountsActions.renameAccount({ account: social, newName: "new social label" })
      );
      expect(
        store.getState().accounts.items.find(account => account.label === social.label)
      ).toBeUndefined();
      expect(
        store.getState().accounts.items.find(account => account.label === "new social label")
      ).toEqual({ ...social, label: "new social label" });
    });

    it("renames ledger account", () => {
      store.dispatch(
        accountsActions.renameAccount({ account: ledger, newName: "new ledger label" })
      );
      expect(
        store.getState().accounts.items.find(account => account.label === ledger.label)
      ).toBeUndefined();
      expect(
        store.getState().accounts.items.find(account => account.label === "new ledger label")
      ).toEqual({ ...ledger, label: "new ledger label" });
    });
  });

  describe("setBackedUpAt", () => {
    const backedUpAt = "2026-12-09T10:00:00.000Z";

    it("records the backup time on a social account only", () => {
      const social = mockSocialAccount(0);
      const otherSocial = mockSocialAccount(1);
      store.dispatch(accountsActions.addAccount(social));
      store.dispatch(accountsActions.addAccount(otherSocial));

      store.dispatch(accountsActions.setBackedUpAt({ pkh: social.address.pkh, backedUpAt }));

      expect(store.getState().accounts.items).toEqual([{ ...social, backedUpAt }, otherSocial]);
    });

    it("ignores accounts that are not social", () => {
      const accounts = [mockMnemonicAccount(0), mockLedgerAccount(1), mockSecretKeyAccount(2)];
      for (const account of accounts) {
        store.dispatch(accountsActions.addAccount(account));
      }

      for (const account of accounts) {
        store.dispatch(accountsActions.setBackedUpAt({ pkh: account.address.pkh, backedUpAt }));
      }
      store.dispatch(accountsActions.setBackedUpAt({ pkh: "tz1unknown", backedUpAt }));

      expect(store.getState().accounts.items).toEqual(accounts);
    });
  });

  describe("sign-in identity", () => {
    const signInIdentity = "dana.k@example.com";

    it("records the identity on a social account only", () => {
      const social = mockSocialAccount(0);
      const others = [mockMnemonicAccount(1), mockLedgerAccount(2), mockSecretKeyAccount(3)];
      for (const account of [social, ...others]) {
        store.dispatch(accountsActions.addAccount(account));
      }

      for (const account of [social, ...others]) {
        store.dispatch(
          accountsActions.setSignInIdentity({ pkh: account.address.pkh, signInIdentity })
        );
      }

      expect(store.getState().accounts.items).toEqual([{ ...social, signInIdentity }, ...others]);
    });

    it("is kept when the account is renamed", () => {
      const social = { ...mockSocialAccount(0, signInIdentity), signInIdentity };
      addTestAccount(store, social);

      store.dispatch(accountsActions.renameAccount({ account: social, newName: "Main" }));

      expect(store.getState().accounts.items).toEqual([
        { ...social, label: "Main", signInIdentity },
      ]);
    });

    it("is left out of the default account, which is stored unencrypted", () => {
      const social = { ...mockSocialAccount(0, signInIdentity), signInIdentity };
      store.dispatch(accountsActions.addAccount(social));

      store.dispatch(accountsActions.setDefaultAccount());

      expect(store.getState().accounts.defaultAccount).not.toHaveProperty("signInIdentity");
      expect(JSON.stringify(store.getState().accounts.defaultAccount)).not.toContain(
        signInIdentity
      );
    });
  });

  describe("storageKey", () => {
    // Stand for wraps of the desktop storage key; nothing here opens them.
    const wrap: IteratedEncryptedData = { iterations: 600_000, iv: "01", salt: "02", data: "03" };
    const newWrap: IteratedEncryptedData = { ...wrap, data: "04" };
    const secret: EncryptedData = { iv: "05", salt: "06", data: "07" };

    beforeEach(() => {
      store.dispatch(accountsActions.setStorageKey(wrap));
    });

    it("is set by setStorageKey", () => {
      expect(store.getState().accounts.storageKey).toEqual(wrap);
    });

    it("is kept by setEncryptedSecrets without one, and replaced by one that carries one", () => {
      store.dispatch(
        accountsActions.setEncryptedSecrets({ seedPhrases: { fp: secret }, secretKeys: {} })
      );

      expect(store.getState().accounts.storageKey).toEqual(wrap);
      expect(store.getState().accounts.seedPhrases).toEqual({ fp: secret });

      store.dispatch(
        accountsActions.setEncryptedSecrets({
          seedPhrases: {},
          secretKeys: {},
          storageKey: newWrap,
        })
      );

      expect(store.getState().accounts.storageKey).toEqual(newWrap);
      expect(store.getState().accounts.seedPhrases).toEqual({});
    });

    it.each([
      { name: "a reset of the accounts", action: accountsActions.reset() },
      { name: "a reset of the whole store", action: { type: "RESET_ALL" } },
    ])("outlives $name, which removes everything else", ({ action }) => {
      addTestAccount(store, mockMnemonicAccount(0));

      store.dispatch(action);

      expect(store.getState().accounts).toEqual({
        items: [],
        seedPhrases: {},
        secretKeys: {},
        password: "",
        alerts: { isSocialLoginWarningShown: false, isExtensionsWarningShown: false },
        storageKey: wrap,
      });
    });

    it("is kept by every other change of the accounts", () => {
      const account = mockMnemonicAccount(0);
      addTestAccount(store, account);
      store.dispatch(accountsActions.setDefaultAccount());
      store.dispatch(accountsActions.renameAccount({ account, newName: "Renamed" }));
      store.dispatch(
        accountsActions.removeMnemonicAndAccounts({ fingerPrint: account.seedFingerPrint })
      );
      store.dispatch(accountsActions.setPassword("in memory"));

      expect(store.getState().accounts.storageKey).toEqual(wrap);
    });
  });

  test("a store that never set one has no storageKey, also after a reset", () => {
    const fresh = makeStore();
    addTestAccount(fresh, mockMnemonicAccount(0));

    fresh.dispatch({ type: "RESET_ALL" });
    fresh.dispatch(accountsActions.reset());

    expect(fresh.getState().accounts).not.toHaveProperty("storageKey");
  });
});

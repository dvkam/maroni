import {
  type ImplicitAccount,
  mockImplicitAccount,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockMultisigAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
  rawAccountFixture,
} from "@maroni/core";
import { type EncryptedData } from "@maroni/crypto";
import { encryptedMnemonic1 } from "@maroni/test-utils";

import { MAINNET } from "@maroni/tezos";

import {
  useCurrentAccount,
  useGetAccountsByFingerPrint,
  useGetAccountsByType,
  useGetBestSignerForAccount,
  useIsOwnedAddress,
  useIsPasswordSet,
  useValidateMasterPassword,
} from "./getAccountData";
import { createStorageKey, wrapStorageKey } from "../persistence/storageKey";
import { makeQueryClient, setAccountStatesData, setMultisigsData } from "../queries";
import { accountsActions } from "../slices";
import { type MaroniStore, makeStore } from "../store";
import { act, addTestAccount, addTestAccounts, renderHook, waitFor } from "../testUtils";

let store: MaroniStore;
beforeEach(() => {
  store = makeStore();
});

describe("getAccountDataHooks", () => {
  describe("useGetAccountsByType", () => {
    const accounts = [
      mockMnemonicAccount(0),
      mockMnemonicAccount(1),
      mockSocialAccount(2),
      mockSocialAccount(3),
      mockLedgerAccount(4),
      mockLedgerAccount(5),
      mockSecretKeyAccount(6),
      mockSecretKeyAccount(7),
    ];
    const accountTypes: ImplicitAccount["type"][] = ["mnemonic", "social", "ledger", "secret_key"];

    beforeEach(() => addTestAccounts(store, accounts));

    it.each(accountTypes)("returns all accounts of given type %s", type => {
      const {
        result: { current: getAccountsByType },
      } = renderHook(() => useGetAccountsByType(), { store });

      expect(getAccountsByType(type)).toHaveLength(2);
      expect(getAccountsByType(type)).toEqual(accounts.filter(account => account.type === type));
    });
  });

  describe("useGetAccountsByFingerPrint", () => {
    beforeEach(() => {
      const mockEnc: EncryptedData = { iv: "iv", salt: "salt", data: "data" };
      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint: "mockPrint1",
          accounts: [
            mockMnemonicAccount(1, { seedFingerPrint: "mockPrint1" }),
            mockMnemonicAccount(3, { seedFingerPrint: "mockPrint1" }),
          ],
          encryptedMnemonic: mockEnc,
        })
      );
      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint: "mockPrint2",
          accounts: [mockMnemonicAccount(2, { seedFingerPrint: "mockPrint2" })],
          encryptedMnemonic: mockEnc,
        })
      );
    });

    it("returns empty list if no accounts match fingerprint", () => {
      const {
        result: { current: getAccountsByFingerPrint },
      } = renderHook(() => useGetAccountsByFingerPrint(), { store });

      expect(getAccountsByFingerPrint("mockPrint3")).toEqual([]);
    });

    it("returns accounts that match fingerprint", () => {
      const {
        result: { current: getAccountsByFingerPrint },
      } = renderHook(() => useGetAccountsByFingerPrint(), { store });

      expect(getAccountsByFingerPrint("mockPrint1")).toEqual([
        mockMnemonicAccount(1, { seedFingerPrint: "mockPrint1" }),
        mockMnemonicAccount(3, { seedFingerPrint: "mockPrint1" }),
      ]);
    });
  });

  describe("useGetBestSignerForAccount", () => {
    it("returns the account itself for implicit accounts", () => {
      const account = mockMnemonicAccount(0);

      addTestAccount(store, account);

      const { result } = renderHook(() => useGetBestSignerForAccount(), { store });
      expect(result.current(account)).toEqual(account);
    });

    it("returns the signer with the biggest balance for multisig accounts", () => {
      const signers = [mockMnemonicAccount(0), mockMnemonicAccount(1), mockMnemonicAccount(2)];
      const multisig = { ...mockMultisigAccount(0), signers: signers.map(s => s.address) };
      const queryClient = makeQueryClient();

      addTestAccounts(store, signers);
      setMultisigsData(queryClient, MAINNET, [multisig]);

      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: mockImplicitAccount(1).address.pkh,
          balance: 5,
        }),
        rawAccountFixture({
          address: mockImplicitAccount(2).address.pkh,
          balance: 1,
        }),
      ]);

      const { result } = renderHook(() => useGetBestSignerForAccount(), { store, queryClient });
      expect(result.current(multisig)).toEqual(mockImplicitAccount(1));
    });
  });

  describe("useIsOwnedAddress", () => {
    beforeEach(() => addTestAccount(store, mockMnemonicAccount(0)));

    it("returns true if account is owned", () => {
      const view = renderHook(() => useIsOwnedAddress(), { store });

      expect(view.result.current(mockImplicitAccount(0).address.pkh)).toEqual(true);
    });

    it("returns false if account is not owned", () => {
      const view = renderHook(() => useIsOwnedAddress(), { store });

      expect(view.result.current(mockImplicitAccount(2).address.pkh)).toEqual(false);
    });
  });

  describe("useValidateMasterPassword", () => {
    it("returns null if no accounts exist", () => {
      const {
        result: { current: result },
      } = renderHook(() => useValidateMasterPassword(), { store });

      expect(result).toEqual(null);
    });

    it("returns null if only social account exists", () => {
      addTestAccount(store, mockSocialAccount(0));
      const {
        result: { current: result },
      } = renderHook(() => useValidateMasterPassword(), { store });

      expect(result).toEqual(null);
    });

    it("returns null if only ledger account exists", () => {
      addTestAccount(store, mockLedgerAccount(0));
      const {
        result: { current: result },
      } = renderHook(() => useValidateMasterPassword(), { store });

      expect(result).toEqual(null);
    });

    it("returns a validation function if mnemonic account exists", async () => {
      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint: "print",
          accounts: [],
          encryptedMnemonic: encryptedMnemonic1,
        })
      );
      const {
        result: { current: result },
      } = renderHook(() => useValidateMasterPassword(), { store });

      // the real PBKDF2 derivation can exceed waitFor's 1s default under parallel test load
      await waitFor(
        async () => {
          await expect(result!("123123123")).resolves.toBeUndefined();
        },
        {
          timeout: 10000,
        }
      );
      await expect(result!("wrong password")).rejects.toThrow("Wrong password.");
    });

    it("returns a validation function if secret key account exists", async () => {
      store.dispatch(
        accountsActions.addSecretKey({
          pkh: "pkh",
          encryptedSecretKey: {
            iv: "0f8864b5a8a7d3a3cb08e48f",
            salt: "aeadfefe2dd85277827a4e36d9b7f1ba4eb4e4a21525e7380b871dec1628c132",
            data: "a1864d8ea65647f11ea9c6df78f0d0fa3609f7363eb6349b29775ab9187c23ba4e7c5dc4a56d8efb76b6d2653aa32196fe34c32ed55402048a75d8082c4868eadcad2a40cd10004833feb3aab9b56d5bb45fff18976f69260cafc6ccac1ea8186f7dc3bc014bdc2ccd72dc9c0e960c7abfde",
          },
        })
      );
      const {
        result: { current: result },
      } = renderHook(() => useValidateMasterPassword(), { store });

      await expect(result!("123123123")).resolves.toBeUndefined();
      await expect(result!("wrong password")).rejects.toThrow("Wrong password.");
    });

    it("checks a desktop wallet's wrapped storage key, also where it has only a Ledger account", async () => {
      addTestAccount(store, mockLedgerAccount(0));
      store.dispatch(
        accountsActions.setStorageKey(await wrapStorageKey(createStorageKey(), "desktop password"))
      );
      const { result } = renderHook(
        () => ({ validate: useValidateMasterPassword(), isSet: useIsPasswordSet() }),
        { store }
      );

      expect(result.current.isSet).toBe(true);
      await expect(result.current.validate!("desktop password")).resolves.toBeUndefined();
      // A wrong password counts like any other.
      await expect(result.current.validate!("wrong password")).rejects.toThrow("Wrong password.");
    });

    it("checks the wrapped storage key rather than the seed phrase where both exist", async () => {
      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint: "print",
          accounts: [],
          encryptedMnemonic: encryptedMnemonic1,
        })
      );
      store.dispatch(
        accountsActions.setStorageKey(await wrapStorageKey(createStorageKey(), "123123123"))
      );
      const unwrap = vi.spyOn(crypto.subtle, "decrypt");
      const {
        result: { current: result },
      } = renderHook(() => useValidateMasterPassword(), { store });

      try {
        await expect(result!("123123123")).resolves.toBeUndefined();
        // One decryption, with the storage key's associated data.
        expect(unwrap).toHaveBeenCalledTimes(1);
        expect(unwrap.mock.calls[0]?.[0]).toHaveProperty("additionalData");
      } finally {
        unwrap.mockRestore();
      }
    });
  });

  describe("useCurrentAccount", () => {
    const account = mockMnemonicAccount(0);

    it("returns undefined if current account is not set", () => {
      const {
        result: { current: currentAccount },
      } = renderHook(() => useCurrentAccount(), { store });

      expect(currentAccount).toBeUndefined();
    });

    it("returns undefined if current account does not exist", () => {
      store.dispatch(accountsActions.setCurrent(account.address.pkh));
      const {
        result: { current: currentAccount },
      } = renderHook(() => useCurrentAccount(), { store });

      expect(currentAccount).toBeUndefined();
    });

    it("returns the current account if it exists", () => {
      addTestAccount(store, account);
      store.dispatch(accountsActions.setCurrent(account.address.pkh));

      const {
        result: { current: currentAccount },
      } = renderHook(() => useCurrentAccount(), { store });

      expect(currentAccount).toEqual(account);
    });

    it("sets the current account to the first available one if it went out of sync", async () => {
      addTestAccount(store, account);
      const anotherAccount = mockSocialAccount(1);
      addTestAccount(store, anotherAccount);

      store.dispatch(accountsActions.setCurrent(anotherAccount.address.pkh));

      const { result } = renderHook(() => useCurrentAccount(), { store });

      expect(result.current).toEqual(anotherAccount);

      await act(() => store.dispatch(accountsActions.removeAccount(anotherAccount)));

      expect(result.current).toEqual(account);
    });

    it("sets the current account undefined if last account was removed", async () => {
      const socialAccount = mockSocialAccount(1);
      addTestAccount(store, socialAccount);

      store.dispatch(accountsActions.setCurrent(socialAccount.address.pkh));

      const { result } = renderHook(() => useCurrentAccount(), { store });

      expect(result.current).toEqual(socialAccount);

      await act(() => store.dispatch(accountsActions.removeAccount(socialAccount)));

      expect(result.current).toBeUndefined();
    });
  });
});

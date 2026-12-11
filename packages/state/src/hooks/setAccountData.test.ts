import { type Curves } from "@taquito/signer";
import {
  type ImplicitAccount,
  type MnemonicAccount,
  type SocialAccount,
  mockImplicitAccount,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";
import { type EncryptedData, decrypt, encrypt } from "@maroni/crypto";
import { mnemonic1 } from "@maroni/test-utils";
import {
  AVAILABLE_DERIVATION_PATH_TEMPLATES,
  derivePublicKeyPair,
  generateHash,
  isAccountRevealed,
  makeDerivationPath,
} from "@maroni/tezos";

import { useRemoveDependenciesAndMultisigs } from "./removeAccountDependencies";
import {
  useDeriveMnemonicAccount,
  useRefreshSignInIdentity,
  useRemoveAccount,
  useRemoveMnemonic,
  useRemoveNonMnemonic,
  useRestoreFromMnemonic,
  useRestoreSocial,
  useSetSocialAccountBackedUp,
} from "./setAccountData";
import { accountsActions } from "../slices";
import { type MaroniStore, makeStore } from "../store";
import {
  act,
  addTestAccount,
  addTestAccounts,
  fakeIsAccountRevealed,
  renderHook,
} from "../testUtils";

let store: MaroniStore;
beforeEach(() => {
  store = makeStore();
});

vi.mock("./removeAccountDependencies");
// Only the two functions are replaced; the attempt limiter around `decrypt` is the real one.
vi.mock("@maroni/crypto", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/crypto")),
  encrypt: vi.fn(),
  decrypt: vi.fn(),
}));
vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  generateHash: vi.fn(),
  isAccountRevealed: vi.fn(),
}));

const mockedUseRemoveDependenciesAndMultisigs = vi.mocked(useRemoveDependenciesAndMultisigs);
const mockedRemoveAccountsDependencies =
  vi.fn<ReturnType<typeof useRemoveDependenciesAndMultisigs>>();

beforeEach(() => {
  mockedUseRemoveDependenciesAndMultisigs.mockReturnValue(mockedRemoveAccountsDependencies);
});

describe.each(["ed25519", "secp256k1", "p256"] as const)(
  "setAccountDataHooks with %s curve",
  curve => {
    describe("mnemonic accounts", () => {
      const LABEL_BASE = "Test acc";
      const PASSWORD = "password";
      const DERIVATION_PATH_TEMPLATE = AVAILABLE_DERIVATION_PATH_TEMPLATES[2]!.value;

      const MOCK_FINGERPRINT = "mockFingerPrint";
      const MOCK_ENCRYPTED: EncryptedData = { iv: "iv", salt: "salt", data: "encrypted" };

      const mnemonicAccount = async (
        index: number,
        label: string,
        accountCurve: Curves
      ): Promise<MnemonicAccount> => {
        const pubKeyPair = await derivePublicKeyPair(
          mnemonic1,
          makeDerivationPath(DERIVATION_PATH_TEMPLATE, index),
          accountCurve
        );
        return {
          curve: accountCurve,
          derivationPath: makeDerivationPath(DERIVATION_PATH_TEMPLATE, index),
          type: "mnemonic",
          pk: pubKeyPair.pk,
          address: { type: "implicit", pkh: pubKeyPair.pkh },
          seedFingerPrint: MOCK_FINGERPRINT,
          label: label,
          derivationPathTemplate: DERIVATION_PATH_TEMPLATE,
          isVerified: true,
        };
      };

      describe("useRestoreFromMnemonic", () => {
        beforeEach(() => {
          vi.mocked(generateHash).mockReturnValue(MOCK_FINGERPRINT);
          vi.mocked(encrypt).mockReturnValue(Promise.resolve(MOCK_ENCRYPTED));
        });

        it("restores only one account if none revealed", async () => {
          const expected: ImplicitAccount[] = [await mnemonicAccount(0, LABEL_BASE, curve)];

          const {
            result: { current: restoreFromMnemonic },
          } = renderHook(() => useRestoreFromMnemonic(), { store });
          await act(async () =>
            restoreFromMnemonic({
              mnemonic: mnemonic1,
              password: PASSWORD,
              derivationPathTemplate: DERIVATION_PATH_TEMPLATE,
              label: LABEL_BASE,
              curve,
            })
          );

          expect(store.getState().accounts.items).toEqual(expected);
          expect(store.getState().accounts.seedPhrases).toEqual({
            [MOCK_FINGERPRINT]: MOCK_ENCRYPTED,
          });
          expect(generateHash).toHaveBeenCalledTimes(1);
          // Encrypts given mnemonic with the given password.
          expect(encrypt).toHaveBeenCalledWith(mnemonic1, PASSWORD);
        });

        it("restores revealed accounts", async () => {
          const expected = [
            await mnemonicAccount(0, LABEL_BASE, curve),
            await mnemonicAccount(1, `${LABEL_BASE} 2`, curve),
            await mnemonicAccount(2, `${LABEL_BASE} 3`, curve),
          ];
          // Reveal mnemonic accounts
          const revealedAccounts = [
            ...expected,
            // Account 3 is not revealed. Restoration stops at first unrevealed account.
            await mnemonicAccount(4, `${LABEL_BASE} 5`, curve),
            await mnemonicAccount(5, `${LABEL_BASE} 6`, curve),
          ];
          vi.mocked(isAccountRevealed).mockImplementation(
            fakeIsAccountRevealed(revealedAccounts.map(account => account.address))
          );

          const {
            result: { current: restoreFromMnemonic },
          } = renderHook(() => useRestoreFromMnemonic(), { store });
          await act(async () =>
            restoreFromMnemonic({
              mnemonic: mnemonic1,
              password: PASSWORD,
              derivationPathTemplate: DERIVATION_PATH_TEMPLATE,
              label: LABEL_BASE,
              curve,
            })
          );

          expect(store.getState().accounts.items).toEqual(expected);
          expect(store.getState().accounts.seedPhrases).toEqual({
            [MOCK_FINGERPRINT]: MOCK_ENCRYPTED,
          });
          expect(generateHash).toHaveBeenCalledTimes(1);
          // Encrypts given mnemonic with the given password.
          expect(encrypt).toHaveBeenCalledWith(mnemonic1, PASSWORD);
        });

        it("assigns unique labels to revealed accounts", async () => {
          // Add existing accounts
          const existingAccounts = [
            mockSocialAccount(0, LABEL_BASE),
            mockSecretKeyAccount(2, `${LABEL_BASE} 3`),
          ];
          addTestAccounts(store, existingAccounts);
          // Labels "labelBase" & "labelBase 3" are taken by other types of accounts.
          // The next available labels are "labelBase 2" & "labelBase 4".
          const expected = [
            await mnemonicAccount(0, `${LABEL_BASE} 2`, curve),
            await mnemonicAccount(1, `${LABEL_BASE} 4`, curve),
            await mnemonicAccount(2, `${LABEL_BASE} 5`, curve),
          ];
          // Reveal mnemonic accounts
          vi.mocked(isAccountRevealed).mockImplementation(
            fakeIsAccountRevealed(expected.map(account => account.address))
          );

          const {
            result: { current: restoreFromMnemonic },
          } = renderHook(() => useRestoreFromMnemonic(), { store });
          await act(async () =>
            restoreFromMnemonic({
              mnemonic: mnemonic1,
              password: PASSWORD,
              derivationPathTemplate: DERIVATION_PATH_TEMPLATE,
              label: LABEL_BASE,
              curve,
            })
          );

          expect(store.getState().accounts.items).toEqual([...existingAccounts, ...expected]);
          expect(store.getState().accounts.seedPhrases).toEqual({
            [MOCK_FINGERPRINT]: MOCK_ENCRYPTED,
          });
        });
      });

      describe("useDeriveMnemonicAccount", () => {
        beforeEach(() => vi.mocked(decrypt).mockResolvedValue(mnemonic1));

        it("throws if we try to derive from an unknown seedphrase", async () => {
          const UNKNOWN_FINGERPRINT = "unknown fingerprint";
          store.dispatch(
            accountsActions.addMnemonicAccounts({
              seedFingerprint: MOCK_FINGERPRINT,
              accounts: [],
              encryptedMnemonic: MOCK_ENCRYPTED,
            })
          );

          const {
            result: { current: deriveMnemonicAccount },
          } = renderHook(() => useDeriveMnemonicAccount(), { store });
          await expect(async () =>
            deriveMnemonicAccount({
              fingerPrint: UNKNOWN_FINGERPRINT,
              password: PASSWORD,
              label: LABEL_BASE,
            })
          ).rejects.toThrow(`No seedphrase found with fingerprint: ${UNKNOWN_FINGERPRINT}`);

          expect(store.getState().accounts.items).toEqual([]);
          expect(store.getState().accounts.seedPhrases).toEqual({
            [MOCK_FINGERPRINT]: MOCK_ENCRYPTED,
          });
        });

        it("derives and adds an account after the last index", async () => {
          const existingAccounts = [
            await mnemonicAccount(0, LABEL_BASE, curve),
            await mnemonicAccount(1, `${LABEL_BASE} 1`, curve),
          ];
          const expected = await mnemonicAccount(2, `${LABEL_BASE} 2`, curve);
          store.dispatch(
            accountsActions.addMnemonicAccounts({
              seedFingerprint: MOCK_FINGERPRINT,
              accounts: existingAccounts,
              encryptedMnemonic: MOCK_ENCRYPTED,
            })
          );

          const {
            result: { current: deriveMnemonicAccount },
          } = renderHook(() => useDeriveMnemonicAccount(), { store });
          await act(async () =>
            deriveMnemonicAccount({
              fingerPrint: MOCK_FINGERPRINT,
              password: PASSWORD,
              label: LABEL_BASE,
            })
          );

          expect(store.getState().accounts.items).toEqual([...existingAccounts, expected]);
          expect(store.getState().accounts.seedPhrases).toEqual({
            [MOCK_FINGERPRINT]: MOCK_ENCRYPTED,
          });
          expect(vi.mocked(decrypt)).toHaveBeenCalledWith(MOCK_ENCRYPTED, PASSWORD);
        });

        it("uses decrypt with encrypted mnemonic stored for the group", async () => {
          const existingAccounts = [
            await mnemonicAccount(0, LABEL_BASE, curve),
            await mnemonicAccount(1, `${LABEL_BASE} 1`, curve),
          ];
          store.dispatch(
            accountsActions.addMnemonicAccounts({
              seedFingerprint: MOCK_FINGERPRINT,
              accounts: existingAccounts,
              encryptedMnemonic: MOCK_ENCRYPTED,
            })
          );

          const {
            result: { current: deriveMnemonicAccount },
          } = renderHook(() => useDeriveMnemonicAccount(), { store });
          await act(async () =>
            deriveMnemonicAccount({
              fingerPrint: MOCK_FINGERPRINT,
              password: PASSWORD,
              label: LABEL_BASE,
            })
          );

          expect(vi.mocked(decrypt)).toHaveBeenCalledWith(MOCK_ENCRYPTED, PASSWORD);
        });

        it("assigns unique label to derived account", async () => {
          const otherAccounts = [
            mockSocialAccount(0, LABEL_BASE),
            mockSecretKeyAccount(2, `${LABEL_BASE} 5`),
          ];
          addTestAccounts(store, otherAccounts);
          const existingAccounts = [
            await mnemonicAccount(0, `${LABEL_BASE} 2`, curve),
            await mnemonicAccount(1, `${LABEL_BASE} 4`, curve),
          ];
          // Labels "labelBase" & "labelBase 5" are taken by other types of accounts.
          // Labels "labelBase 2" & "labelBase 4" are taken by existing mnemonic accounts.
          // The next available label is "labelBase 3".
          const expected = await mnemonicAccount(2, `${LABEL_BASE} 3`, curve);
          store.dispatch(
            accountsActions.addMnemonicAccounts({
              seedFingerprint: MOCK_FINGERPRINT,
              accounts: existingAccounts,
              encryptedMnemonic: MOCK_ENCRYPTED,
            })
          );

          const {
            result: { current: deriveMnemonicAccount },
          } = renderHook(() => useDeriveMnemonicAccount(), { store });
          await act(async () =>
            deriveMnemonicAccount({
              fingerPrint: MOCK_FINGERPRINT,
              password: PASSWORD,
              label: LABEL_BASE,
            })
          );

          expect(store.getState().accounts.items).toEqual([
            ...otherAccounts,
            ...existingAccounts,
            expected,
          ]);
          expect(store.getState().accounts.seedPhrases).toEqual({
            [MOCK_FINGERPRINT]: MOCK_ENCRYPTED,
          });
        });
      });
    });
  }
);

describe("useRemoveMnemonic", () => {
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

  it("deletes all accounts with given fingerprint", () => {
    const {
      result: { current: removeMnemonic },
    } = renderHook(() => useRemoveMnemonic(), { store });

    act(() => removeMnemonic("mockPrint1"));

    expect(store.getState().accounts.items).toEqual([
      mockImplicitAccount(2, undefined, "mockPrint2"),
    ]);
  });

  it("calls removeAccountsDependencies with all accounts with given fingerprint", () => {
    const {
      result: { current: removeMnemonic },
    } = renderHook(() => useRemoveMnemonic(), { store });

    act(() => removeMnemonic("mockPrint1"));

    expect(mockedRemoveAccountsDependencies).toHaveBeenCalledWith([
      mockImplicitAccount(1, undefined, "mockPrint1"),
      mockImplicitAccount(3, undefined, "mockPrint1"),
    ]);
  });
});

describe("useRemoveNonMnemonic", () => {
  const accounts = [
    mockSocialAccount(1),
    mockSocialAccount(2),
    mockLedgerAccount(3),
    mockLedgerAccount(4),
    mockSecretKeyAccount(5),
    mockSecretKeyAccount(6),
  ];

  beforeEach(() => addTestAccounts(store, accounts));

  describe.each(["social" as const, "ledger" as const, "secret_key" as const])(
    "for %s type",
    type => {
      it("deletes all accounts", () => {
        const {
          result: { current: removeNonMnemonic },
        } = renderHook(() => useRemoveNonMnemonic(), { store });

        act(() => removeNonMnemonic(type));

        expect(store.getState().accounts.items).toEqual(
          accounts.filter(account => account.type !== type)
        );
      });

      it("calls removeAccountsDependencies with all accounts", () => {
        const {
          result: { current: removeNonMnemonic },
        } = renderHook(() => useRemoveNonMnemonic(), { store });

        act(() => removeNonMnemonic(type));

        expect(mockedRemoveAccountsDependencies).toHaveBeenCalledWith(
          accounts.filter(account => account.type === type)
        );
      });
    }
  );
});

describe("useRemoveAccount", () => {
  it("deletes secret key on deleting secret key account", () => {
    const account = mockSecretKeyAccount(0);
    addTestAccount(store, account);
    store.dispatch(
      accountsActions.addSecretKey({
        pkh: account.address.pkh,
        encryptedSecretKey: { iv: "iv", salt: "salt", data: "encryptedSecretKey" },
      })
    );

    const {
      result: { current: removeAccount },
    } = renderHook(() => useRemoveAccount(), { store });
    act(() => removeAccount(account));

    expect(store.getState().accounts.items).toEqual([]);
    expect(store.getState().accounts.secretKeys).toEqual({});
  });

  it("calls removeAccountsDependencies with the account", () => {
    const {
      result: { current: removeAccount },
    } = renderHook(() => useRemoveAccount(), { store });

    act(() => removeAccount(mockSocialAccount(5)));

    expect(mockedRemoveAccountsDependencies).toHaveBeenCalledWith([mockSocialAccount(5)]);
  });
});

describe("useSetSocialAccountBackedUp", () => {
  it("stores the backup time as an ISO string", () => {
    const account = mockSocialAccount(0);
    addTestAccount(store, account);
    const {
      result: { current: setBackedUp },
    } = renderHook(() => useSetSocialAccountBackedUp(), { store });

    act(() => {
      setBackedUp(account.address.pkh, new Date("2026-12-09T10:00:00.000Z"));
    });

    expect(store.getState().accounts.items).toEqual([
      { ...account, backedUpAt: "2026-12-09T10:00:00.000Z" },
    ]);
  });
});

describe("useRestoreSocial", () => {
  const { pk, address } = mockSocialAccount(0);

  it("stores the sign-in identity apart from the label", () => {
    const {
      result: { current: restoreSocial },
    } = renderHook(() => useRestoreSocial(), { store });

    act(() => restoreSocial(pk, address.pkh, "dana.k@example.com", "google", "dana.k@example.com"));

    expect(store.getState().accounts.items).toEqual([
      {
        type: "social",
        pk,
        address,
        idp: "google",
        label: "dana.k@example.com",
        signInIdentity: "dana.k@example.com",
      },
    ]);
  });

  it("leaves the identity out when the provider gave none", () => {
    const {
      result: { current: restoreSocial },
    } = renderHook(() => useRestoreSocial(), { store });

    act(() => restoreSocial(pk, address.pkh, "1234567890", "twitter"));

    expect(store.getState().accounts.items[0]).not.toHaveProperty("signInIdentity");
  });
});

const refresh = (
  account: SocialAccount,
  signedIn: Parameters<ReturnType<typeof useRefreshSignInIdentity>>[1]
) => {
  const {
    result: { current: refreshSignInIdentity },
  } = renderHook(() => useRefreshSignInIdentity(), { store });
  act(() => refreshSignInIdentity(account, signedIn));
};

describe("useRefreshSignInIdentity", () => {
  const renamed = mockSocialAccount(0, "Main");
  const pkh = renamed.address.pkh;

  beforeEach(() => {
    addTestAccount(store, renamed);
  });

  it("fills in the identity of an older account when the sign-in opens it", () => {
    refresh(renamed, { pkh, email: "dana.k@example.com", name: "Dana K" });

    expect(store.getState().accounts.items).toEqual([
      { ...renamed, signInIdentity: "dana.k@example.com" },
    ]);
  });

  it("uses the name when the provider gives no email", () => {
    refresh(renamed, { pkh, email: "", name: "dana_makes" });

    expect(store.getState().accounts.items[0]).toHaveProperty("signInIdentity", "dana_makes");
  });

  it("replaces an identity that has changed and never touches the label", () => {
    const stored = { ...renamed, signInIdentity: "old@example.com" };
    store.dispatch(accountsActions.setSignInIdentity({ pkh, signInIdentity: "old@example.com" }));

    refresh(stored, { pkh, email: "new@example.com" });

    expect(store.getState().accounts.items).toEqual([
      { ...renamed, label: "Main", signInIdentity: "new@example.com" },
    ]);
  });

  it("ignores a sign-in that opened a different account", () => {
    refresh(renamed, { pkh: mockSocialAccount(1).address.pkh, email: "other@example.com" });

    expect(store.getState().accounts.items).toEqual([renamed]);
  });

  it("keeps the stored identity when the sign-in reports none", () => {
    const stored = { ...renamed, signInIdentity: "dana.k@example.com" };
    store.dispatch(
      accountsActions.setSignInIdentity({ pkh, signInIdentity: "dana.k@example.com" })
    );

    refresh(stored, { pkh, email: undefined, name: " " });

    expect(store.getState().accounts.items).toEqual([stored]);
  });

  it("stores nothing but the identity", () => {
    const signedIn = { pkh, email: "dana.k@example.com", secretKey: "spsk-not-stored" };

    refresh(renamed, signedIn);

    expect(JSON.stringify(store.getState())).not.toContain("spsk-not-stored");
  });
});

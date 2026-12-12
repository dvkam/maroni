import {
  type ImplicitAccount,
  type SecretKeyAccount,
  type SocialAccount,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";
import { PASSWORD_ATTEMPTS_STORAGE_KEY, encrypt } from "@maroni/crypto";
import { forIDP } from "@maroni/social-auth";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
  mockToast,
  setProtocolSettingsData,
} from "@maroni/state";
import { encryptedMnemonic1 } from "@maroni/test-utils";
import type * as MaroniTezosModule from "@maroni/tezos";
import {
  ChainMismatchError,
  MAINNET,
  SHADOWNET,
  SignerMismatchError,
  getPublicKeyPairFromSk,
  makeToolkit,
  parseImplicitPkh,
} from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { SignButton } from "./SignButton";
import { act, render, screen, userEvent, waitFor } from "../../testUtils";

vi.mock("@maroni/social-auth", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  forIDP: vi.fn(),
}));
// The real makeToolkit, which tests replace only where they need a connected Ledger.
vi.mock("@maroni/tezos", async importOriginal => {
  const actual = await importOriginal<typeof MaroniTezosModule>();
  return { ...actual, makeToolkit: vi.fn(actual.makeToolkit) };
});

const SAVED_KEY_MISMATCH =
  "The saved key for this account doesn't match its address. Nothing was signed. Remove the account and import it again from its seed phrase or secret key.";
const LEDGER_HINT =
  "Please connect your ledger, open Tezos app and try submitting transaction again";

const TZ5_ACCOUNT: SecretKeyAccount = {
  type: "secret_key",
  label: "PQ Account",
  curve: "mldsa44",
  address: parseImplicitPkh("tz5M24YCr6jPP3Uk5zkiPjtMkWC3tdok7YXg"),
  pk: "mdpk1test",
};

const Wrapper = ({
  signer,
  isOffChainSign = false,
  onSubmit = vi.fn(),
}: {
  signer: ImplicitAccount;
  isOffChainSign?: boolean;
  onSubmit?: () => Promise<void>;
}) =>
  isOffChainSign ? (
    <SignButton isOffChainSign onSubmit={onSubmit} signer={signer} />
  ) : (
    <SignButton network={MAINNET} onSubmit={onSubmit} signer={signer} />
  );

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

describe("<SignButton /> tz5 guard", () => {
  it("disables signing and shows a notice when tz5 is disabled on the network", async () => {
    const user = userEvent.setup();
    const queryClient = makeQueryClient();
    setProtocolSettingsData(queryClient, MAINNET, {
      unstakeFinalizationDelay: 4,
      consensusRightsDelay: 2,
      tz5AccountEnable: false,
    });

    render(<Wrapper signer={TZ5_ACCOUNT} />, { store, queryClient });

    await act(() => user.type(screen.getByTestId("password"), "12345678"));
    await act(() => user.tab());

    expect(screen.getByTestId("tz5-disabled-notice")).toBeVisible();
    expect(screen.getByTestId("tz5-disabled-notice")).toHaveTextContent(
      "Post-quantum (tz5) accounts are not enabled on Mainnet yet."
    );
    expect(screen.getByRole("button", { name: "Confirm transaction" })).toBeDisabled();
  });

  it("enables signing when tz5_account_enable is true on the network", async () => {
    const user = userEvent.setup();
    const queryClient = makeQueryClient();
    setProtocolSettingsData(queryClient, MAINNET, {
      unstakeFinalizationDelay: 4,
      consensusRightsDelay: 2,
      tz5AccountEnable: true,
    });

    render(<Wrapper signer={TZ5_ACCOUNT} />, { store, queryClient });

    await act(() => user.type(screen.getByTestId("password"), "12345678"));
    await act(() => user.tab());

    expect(screen.queryByTestId("tz5-disabled-notice")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm transaction" })).toBeEnabled();
  });

  it("allows off-chain payload signing for tz5 even when tz5_account_enable is false", async () => {
    const user = userEvent.setup();
    const queryClient = makeQueryClient();
    setProtocolSettingsData(queryClient, MAINNET, {
      unstakeFinalizationDelay: 4,
      consensusRightsDelay: 2,
      tz5AccountEnable: false,
    });

    render(<Wrapper isOffChainSign signer={TZ5_ACCOUNT} />, { store, queryClient });

    await act(() => user.type(screen.getByTestId("password"), "12345678"));
    await act(() => user.tab());

    expect(screen.queryByTestId("tz5-disabled-notice")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm transaction" })).toBeEnabled();
  });
});

describe("<SignButton /> for a social account", () => {
  // Public test fixtures from the repository, not real wallets.
  const KEY = "spsk24EJohZHJkZnWEzj3w9wE7BFARpFmq5WAo9oTtqjdJ2t4pyoB3";
  const OTHER_KEY = "spsk2jm29sHC99HDi64VBpSwEMZRQ7WfHdvQPVMZCkyWyR4spBrtRW";
  let renamed: SocialAccount;

  const signInWith = (secretKey: string, email: string) =>
    vi.mocked(forIDP).mockReturnValue({
      getCredentials: () => Promise.resolve({ secretKey, id: email, email, name: "Dana K" }),
    } as unknown as ReturnType<typeof forIDP>);

  beforeAll(async () => {
    const { pk, pkh } = await getPublicKeyPairFromSk(KEY);
    // Added before the identity was stored, then renamed: nothing to recover it from.
    renamed = { ...mockSocialAccount(0, "Main"), pk, address: { type: "implicit", pkh } };
  });

  beforeEach(() => {
    addTestAccount(store, renamed);
  });

  it("records who signed in when the sign-in opens this account", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve());
    signInWith(KEY, "dana.k@example.com");
    render(<Wrapper onSubmit={onSubmit} signer={renamed} />, { store });

    await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(store.getState().accounts.items).toEqual([
      { ...renamed, signInIdentity: "dana.k@example.com" },
    ]);
    expect(JSON.stringify(store.getState())).not.toContain(KEY);
  });

  it("leaves the account alone when the sign-in opens a different one", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve());
    signInWith(OTHER_KEY, "other@example.com");
    render(<Wrapper onSubmit={onSubmit} signer={renamed} />, { store });

    await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));

    // Signing is refused, and the stored identity stays as it was.
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ status: "error" }))
    );
    expect(onSubmit).not.toHaveBeenCalled();
    expect(store.getState().accounts.items).toEqual([renamed]);
  });

  it("refuses to sign on a custom network whose RPC now reports another chain", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve());
    signInWith(KEY, "dana.k@example.com");
    // Every RPC request is answered with Mainnet's chain id; no request leaves the test.
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => Promise.resolve(Response.json(MAINNET.chainId)))
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const network = { ...SHADOWNET, name: "custom", rpcUrl: "https://rpc.custom.example" };
    render(<SignButton network={network} onSubmit={onSubmit} signer={renamed} />, { store });

    await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "error",
          description:
            "custom's RPC now points to a different chain. Nothing was sent. Check the RPC in Network settings.",
        })
      )
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("<SignButton /> with a saved key that is not the account's", () => {
  const PASSWORD = "123123123";

  const signWithPassword = async (signer: ImplicitAccount, onSubmit: () => Promise<void>) => {
    const user = userEvent.setup();
    render(<Wrapper onSubmit={onSubmit} signer={signer} />, { store });

    await act(() => user.type(screen.getByTestId("password"), PASSWORD));
    await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));
  };

  it("refuses a mnemonic account whose seed derives another address", async () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    // The fixture address is not the one the seed derives at the account's path.
    const account = mockMnemonicAccount(0);
    store.dispatch(
      accountsActions.addMnemonicAccounts({
        seedFingerprint: account.seedFingerPrint,
        accounts: [account],
        encryptedMnemonic: encryptedMnemonic1,
      })
    );

    await signWithPassword(account, onSubmit);

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ status: "error", description: SAVED_KEY_MISMATCH })
      )
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("refuses a secret key account whose stored key is another account's", async () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    const account = mockSecretKeyAccount(0);
    addTestAccount(store, account);
    store.dispatch(
      accountsActions.addSecretKey({
        pkh: account.address.pkh,
        encryptedSecretKey: await encrypt(
          "edsk3QoqBuvdamxouPhin7swCvkQNgq4jP5KZPbwWNnwdZpSpJiEbq",
          PASSWORD
        ),
      })
    );

    await signWithPassword(account, onSubmit);

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ status: "error", description: SAVED_KEY_MISMATCH })
      )
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("<SignButton /> with a wrong password", () => {
  it("says so at the password field, marked invalid, until the password is edited", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve());
    const account = mockMnemonicAccount(0);
    store.dispatch(
      accountsActions.addMnemonicAccounts({
        seedFingerprint: account.seedFingerPrint,
        accounts: [account],
        encryptedMnemonic: encryptedMnemonic1,
      })
    );
    render(<Wrapper onSubmit={onSubmit} signer={account} />, { store });
    const field = screen.getByLabelText("Password");

    await act(() => user.type(field, "not the password"));
    await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));

    await waitFor(() => expect(field).toBeInvalid());
    expect(field).toHaveAccessibleDescription("Wrong password.");
    expect(field).toHaveValue("not the password");
    expect(screen.getByRole("alert")).toHaveTextContent("Wrong password.");
    // It is said there only: an expected outcome, not a failure of the app.
    expect(mockToast).not.toHaveBeenCalled();
    expect(store.getState().errors).toEqual([]);
    expect(onSubmit).not.toHaveBeenCalled();

    await act(() => user.type(field, "!"));

    expect(field).toBeValid();
    expect(field).not.toHaveAccessibleDescription();
    expect(screen.queryByText("Wrong password.")).not.toBeInTheDocument();
  });

  it("says at the password field how long to wait after too many", async () => {
    const user = userEvent.setup();
    const waitMessage = "Too many attempts. Try again in 1 minute. The password was not checked.";
    localStorage.setItem(
      PASSWORD_ATTEMPTS_STORAGE_KEY,
      JSON.stringify({ failedCount: 3, lockedUntilMs: Date.now() + 60_000 })
    );
    const onSubmit = vi.fn(() => Promise.resolve());
    const account = mockMnemonicAccount(0);
    store.dispatch(
      accountsActions.addMnemonicAccounts({
        seedFingerprint: account.seedFingerPrint,
        accounts: [account],
        encryptedMnemonic: encryptedMnemonic1,
      })
    );
    render(<Wrapper onSubmit={onSubmit} signer={account} />, { store });
    const field = screen.getByLabelText("Password");

    await act(() => user.type(field, "123123123"));
    await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));

    await waitFor(() => expect(field).toBeInvalid());
    expect(field).toHaveAccessibleDescription(waitMessage);
    expect(field).toHaveValue("123123123");
    expect(mockToast).not.toHaveBeenCalled();
    expect(store.getState().errors).toEqual([]);
    expect(onSubmit).not.toHaveBeenCalled();

    await act(() => user.type(field, "4"));

    expect(field).toBeValid();
    expect(field).not.toHaveAccessibleDescription();
  });
});

const signWithLedger = async (onSubmit: () => Promise<void>) => {
  const user = userEvent.setup();
  render(<Wrapper onSubmit={onSubmit} signer={mockLedgerAccount(0)} />, { store });

  await act(() => user.click(screen.getByRole("button", { name: "Confirm transaction" })));
};

describe("<SignButton /> for a Ledger account", () => {
  it("shows the mismatch message without the connection hint when the Ledger holds another account", async () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    vi.mocked(makeToolkit).mockRejectedValueOnce(new SignerMismatchError("ledger"));

    await signWithLedger(onSubmit);

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "error",
          description:
            "This Ledger doesn't hold the key for this account. Nothing was signed. Connect the Ledger you added the account from. If you used a passphrase on it, unlock it with the same one.",
        })
      )
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows the refusal of another chain without the connection hint", async () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    vi.mocked(makeToolkit).mockRejectedValueOnce(new ChainMismatchError("custom"));

    await signWithLedger(onSubmit);

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "error",
          description:
            "custom's RPC now points to a different chain. Nothing was sent. Check the RPC in Network settings.",
        })
      )
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("adds the connection hint to other Ledger errors", async () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    vi.mocked(makeToolkit).mockRejectedValueOnce(new CustomError("The Ledger is locked."));

    await signWithLedger(onSubmit);

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "error",
          description: `The Ledger is locked. ${LEDGER_HINT}`,
        })
      )
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

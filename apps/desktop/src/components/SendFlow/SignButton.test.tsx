import {
  type ImplicitAccount,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
} from "@maroni/core";
import { PASSWORD_ATTEMPTS_STORAGE_KEY, encrypt } from "@maroni/crypto";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeStore,
  mockToast,
} from "@maroni/state";
import { encryptedMnemonic1 } from "@maroni/test-utils";
import type * as MaroniTezosModule from "@maroni/tezos";
import { MAINNET, SignerMismatchError, makeToolkit } from "@maroni/tezos";

import { SignButton } from "./SignButton";
import { act, render, screen, userEvent, waitFor } from "../../mocks/testUtils";

// The real makeToolkit, which tests replace only where they need a connected Ledger.
vi.mock("@maroni/tezos", async importOriginal => {
  const actual = await importOriginal<typeof MaroniTezosModule>();
  return { ...actual, makeToolkit: vi.fn(actual.makeToolkit) };
});

const PASSWORD = "123123123";
const SAVED_KEY_MISMATCH =
  "The saved key for this account doesn't match its address. Nothing was signed. Remove the account and import it again from its seed phrase or secret key.";

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

const signWithPassword = async (signer: ImplicitAccount, onSubmit: () => Promise<void>) => {
  const user = userEvent.setup();
  render(<SignButton network={MAINNET} onSubmit={onSubmit} signer={signer} />, { store });

  await act(() => user.click(screen.getByLabelText("Password")));
  await act(() => user.type(screen.getByLabelText("Password"), PASSWORD));
  await act(() => user.tab());
  await act(() => user.click(screen.getByRole("button", { name: "Submit Transaction" })));
};

describe("<SignButton /> with a saved key that is not the account's", () => {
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
  const addAccount = () => {
    const account = mockMnemonicAccount(0);
    store.dispatch(
      accountsActions.addMnemonicAccounts({
        seedFingerprint: account.seedFingerPrint,
        accounts: [account],
        encryptedMnemonic: encryptedMnemonic1,
      })
    );
    return account;
  };

  const submit = async (password: string) => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve());
    render(<SignButton network={MAINNET} onSubmit={onSubmit} signer={addAccount()} />, { store });
    const field = screen.getByLabelText("Password");

    await act(() => user.type(field, password));
    await act(() => user.click(screen.getByRole("button", { name: "Submit Transaction" })));

    return { user, field, onSubmit };
  };

  it("says so at the password field, marked invalid, until the password is edited", async () => {
    const { user, field, onSubmit } = await submit("not the password");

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
    const waitMessage = "Too many attempts. Try again in 1 minute. The password was not checked.";
    localStorage.setItem(
      PASSWORD_ATTEMPTS_STORAGE_KEY,
      JSON.stringify({ failedCount: 3, lockedUntilMs: Date.now() + 60_000 })
    );

    const { user, field, onSubmit } = await submit(PASSWORD);

    await waitFor(() => expect(field).toBeInvalid());
    expect(field).toHaveAccessibleDescription(waitMessage);
    expect(field).toHaveValue(PASSWORD);
    expect(mockToast).not.toHaveBeenCalled();
    expect(store.getState().errors).toEqual([]);
    expect(onSubmit).not.toHaveBeenCalled();

    await act(() => user.type(field, "4"));

    expect(field).toBeValid();
    expect(field).not.toHaveAccessibleDescription();
  });
});

describe("<SignButton /> for a Ledger account", () => {
  it("shows the mismatch message without the connection hint when the Ledger holds another account", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve());
    vi.mocked(makeToolkit).mockRejectedValueOnce(new SignerMismatchError("ledger"));
    render(<SignButton network={MAINNET} onSubmit={onSubmit} signer={mockLedgerAccount(0)} />, {
      store,
    });

    await act(() => user.click(screen.getByRole("button", { name: "Sign with Ledger" })));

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
});

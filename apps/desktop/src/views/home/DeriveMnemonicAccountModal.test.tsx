import { Modal } from "@maroni/components/ui";
import { mockMnemonicAccount } from "@maroni/core";
import { PASSWORD_ATTEMPTS_STORAGE_KEY } from "@maroni/crypto";
import { type MaroniStore, accountsActions, makeStore, mockToast } from "@maroni/state";
import { encryptedMnemonic1 } from "@maroni/test-utils";

import { DeriveMnemonicAccountModal } from "./DeriveMnemonicAccountModal";
import { act, render, screen, userEvent, waitFor } from "../../mocks/testUtils";

const account = mockMnemonicAccount(0);

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  // The seed phrase is encrypted with the fixture password "123123123".
  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: account.seedFingerPrint,
      accounts: [account],
      encryptedMnemonic: encryptedMnemonic1,
    })
  );
});

const submitPassword = async (password: string, fingerPrint = account.seedFingerPrint) => {
  const user = userEvent.setup();
  const onDone = vi.fn();
  render(
    <Modal isOpen onClose={() => {}}>
      <DeriveMnemonicAccountModal fingerPrint={fingerPrint} onDone={onDone} />
    </Modal>,
    { store }
  );
  await act(() => user.type(screen.getByTestId("name"), "Derived"));
  await act(() => user.click(screen.getByRole("button", { name: "Continue" })));
  const field = screen.getByLabelText("Password");
  await act(() => user.type(field, password));
  await act(() => user.click(screen.getByRole("button", { name: "Submit" })));
  return { user, field, onDone };
};

describe("<DeriveMnemonicAccountModal />", () => {
  it("says at the password field that the password is wrong, until it is edited", async () => {
    const { user, field, onDone } = await submitPassword("not the password");

    await waitFor(() => expect(field).toBeInvalid());
    expect(field).toHaveAccessibleDescription("Wrong password.");
    expect(field).toHaveValue("not the password");
    expect(mockToast).not.toHaveBeenCalled();
    expect(store.getState().errors).toEqual([]);
    expect(store.getState().accounts.items).toEqual([account]);
    expect(onDone).not.toHaveBeenCalled();

    await act(() => user.type(field, "!"));

    expect(field).toBeValid();
    expect(field).not.toHaveAccessibleDescription();
  });

  it("says at the password field how long to wait after too many", async () => {
    const waitMessage = "Too many attempts. Try again in 1 minute. The password was not checked.";
    localStorage.setItem(
      PASSWORD_ATTEMPTS_STORAGE_KEY,
      JSON.stringify({ failedCount: 3, lockedUntilMs: Date.now() + 60_000 })
    );

    const { field } = await submitPassword("123123123");

    await waitFor(() => expect(field).toHaveAccessibleDescription(waitMessage));
    expect(field).toBeInvalid();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("shows any other failure as a notice", async () => {
    const { field } = await submitPassword("123123123", "unknown");

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Failed to derive new account",
          description: "No seedphrase found with fingerprint: unknown",
          status: "error",
        })
      )
    );
    expect(field).toBeValid();
  });
});

vi.mock("../../vault/saveAccount", () => ({ confirmAccountSave: vi.fn(async () => {}) }));

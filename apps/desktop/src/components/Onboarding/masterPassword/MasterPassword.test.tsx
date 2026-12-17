import { mockMnemonicAccount } from "@maroni/core";
import { PASSWORD_ATTEMPTS_STORAGE_KEY } from "@maroni/crypto";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeStore,
  mockToast,
} from "@maroni/state";
import { encryptedMnemonic1, mnemonic1 } from "@maroni/test-utils";

import { MasterPassword } from "./MasterPassword";
import { act, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";

const onClose = vi.fn(() => {});

const account = mockMnemonicAccount(0);

const fixture = () => {
  const account = {
    type: "mnemonic" as const,
    mnemonic: mnemonic1,
    label: "Some Account",
    derivationPathTemplate: "any",
  };
  return <MasterPassword account={account} onClose={onClose} />;
};

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

describe("<MasterPassword />", () => {
  test("Display set password", () => {
    render(fixture(), { store });

    expect(screen.getByTestId("confirmation")).toBeInTheDocument();
  });

  test("Display enter password", () => {
    addTestAccount(store, account);
    render(fixture(), { store });

    expect(screen.getByTestId("confirmation")).toBeInTheDocument();
  });

  describe("when a password is set", () => {
    beforeEach(() => {
      // The seed phrase is encrypted with the fixture password "123123123".
      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint: account.seedFingerPrint,
          accounts: [account],
          encryptedMnemonic: encryptedMnemonic1,
        })
      );
    });

    const submit = async (password: string, props: { onVerify?: () => void } = {}) => {
      const user = userEvent.setup();
      render(<MasterPassword {...props} />, { store });
      const field = screen.getByLabelText("Password");
      await act(() => user.type(field, password));
      await act(() => user.click(screen.getByRole("button", { name: "Submit" })));
      return { user, field };
    };

    test("says at the field that the password is wrong, until it is edited", async () => {
      const onVerify = vi.fn();

      const { user, field } = await submit("not the password", { onVerify });

      await waitFor(() => expect(field).toBeInvalid());
      expect(field).toHaveAccessibleDescription("Wrong password.");
      expect(field).toHaveValue("not the password");
      expect(mockToast).not.toHaveBeenCalled();
      expect(store.getState().errors).toEqual([]);
      expect(onVerify).not.toHaveBeenCalled();

      await act(() => user.type(field, "!"));

      expect(field).toBeValid();
      expect(field).not.toHaveAccessibleDescription();
    });

    test("says at the field how long to wait after too many", async () => {
      const waitMessage = "Too many attempts. Try again in 1 minute. The password was not checked.";
      localStorage.setItem(
        PASSWORD_ATTEMPTS_STORAGE_KEY,
        JSON.stringify({ failedCount: 3, lockedUntilMs: Date.now() + 60_000 })
      );

      const { field } = await submit("123123123", { onVerify: vi.fn() });

      await waitFor(() => expect(field).toHaveAccessibleDescription(waitMessage));
      expect(field).toBeInvalid();
      expect(mockToast).not.toHaveBeenCalled();
    });

    test("shows a failure that is not about the password as a notice", async () => {
      // Neither an account to add nor anything to verify for.
      const { field } = await submit("123123123");

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({ status: "error", description: "No account data provided." })
        )
      );
      expect(field).toBeValid();
    });
  });
});

vi.mock("../../../vault/saveAccount", () => ({ confirmAccountSave: vi.fn(async () => {}) }));

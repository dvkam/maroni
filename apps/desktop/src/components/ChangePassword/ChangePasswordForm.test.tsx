import { Modal } from "@maroni/components/ui";
import { mockMnemonicAccount } from "@maroni/core";
import { PASSWORD_ATTEMPTS_STORAGE_KEY } from "@maroni/crypto";
import {
  type MaroniStore,
  accountsActions,
  changeMnemonicPassword,
  makeStore,
  mockToast,
} from "@maroni/state";
import { encryptedMnemonic1 } from "@maroni/test-utils";

import { ChangePasswordForm } from "./ChangePasswordForm";
import { act, fireEvent, render, screen, userEvent, waitFor } from "../../mocks/testUtils";
import { type PasswordChangeOutcome } from "../../vault/vault";

// The vault changes the password of the open wallet: here, the test's store, with the thunk the
// vault runs (its storage checks are tested in ../../vault/vault.test.ts).
const opened = vi.hoisted(() => ({
  store: null as MaroniStore | null,
  outcome: "changed" as PasswordChangeOutcome,
}));
vi.mock("../../vault/appVault", () => ({
  vault: {
    changePassword: async (currentPassword: string, newPassword: string) => {
      await opened.store?.dispatch(changeMnemonicPassword({ currentPassword, newPassword }));
      return opened.outcome;
    },
  },
}));
const fixture = () => (
  <Modal isOpen={true} onClose={() => {}}>
    <ChangePasswordForm />
  </Modal>
);

describe("ChangePassword Form", () => {
  describe("currentPassword", () => {
    it("is empty by default", () => {
      render(fixture());
      expect(screen.getByLabelText("Current Password")).toHaveValue("");
    });

    it("is required", async () => {
      render(fixture());

      fireEvent.blur(screen.getByLabelText("Current Password"));

      await waitFor(() => {
        expect(screen.getByTestId("current-password-error")).toHaveTextContent(
          "Current password is required"
        );
      });
    });
  });
  describe("newPassword", () => {
    it("is empty by default", () => {
      render(fixture());

      expect(screen.getByTestId("new-password")).toHaveValue("");
    });

    it("is required", async () => {
      render(fixture());

      fireEvent.blur(screen.getByTestId("new-password"));

      await waitFor(() => {
        expect(screen.getByTestId("new-password-error")).toHaveTextContent(
          "New password is required"
        );
      });
    });

    it("leaves a weak password to the strength checklist instead of an error message", async () => {
      render(fixture());
      const newPasswordInput = screen.getByTestId("new-password");

      fireEvent.change(newPasswordInput, { target: { value: "weak" } });
      fireEvent.blur(newPasswordInput);

      await waitFor(() => expect(screen.getByTestId("minlength-failed")).toBeInTheDocument());
      expect(screen.queryByTestId("new-password-error")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Update Password" })).toBeDisabled();
    });
  });
  describe("newPasswordConfirmation", () => {
    it("is empty by default", () => {
      render(fixture());

      expect(screen.getByTestId("new-password-confirmation")).toHaveValue("");
    });

    it("is required", async () => {
      render(fixture());

      fireEvent.blur(screen.getByTestId("new-password-confirmation"));

      await waitFor(() => {
        expect(screen.getByTestId("new-password-confirmation-error")).toHaveTextContent(
          "Confirmation is required"
        );
      });
    });

    it("requires same password", async () => {
      render(fixture());
      const newPasswordInput = screen.getByTestId("new-password");
      const newPasswordConfirmationInput = screen.getByTestId("new-password-confirmation");

      fireEvent.change(newPasswordInput, { target: { value: "myPassword" } });
      fireEvent.change(newPasswordConfirmationInput, { target: { value: "myWrongPassword" } });
      fireEvent.blur(newPasswordConfirmationInput);

      await waitFor(() => {
        expect(screen.getByTestId("new-password-confirmation-error")).toHaveTextContent(
          "Your new passwords do not match"
        );
      });
    });
  });

  describe("Submit Button", () => {
    it("Submit Button is enabled with valid form", async () => {
      render(fixture());
      const currentPasswordInput = screen.getByTestId("current-password");
      const newPasswordInput = screen.getByTestId("new-password");
      const newPasswordConfirmationInput = screen.getByTestId("new-password-confirmation");

      fireEvent.change(currentPasswordInput, { target: { value: "myOldPassword" } });
      fireEvent.change(newPasswordInput, { target: { value: "myNewPassword123L!" } });
      fireEvent.change(newPasswordConfirmationInput, { target: { value: "myNewPassword123L!" } });

      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Update Password" })).toBeEnabled();
      });
    });
  });

  describe("current password check", () => {
    const NEW_PASSWORD = "myNewPassword123L!";

    // A wallet whose seed phrase is encrypted with the fixture password "123123123".
    const walletStore = (): MaroniStore => {
      const store = makeStore();
      const account = mockMnemonicAccount(0);
      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint: account.seedFingerPrint,
          accounts: [account],
          encryptedMnemonic: encryptedMnemonic1,
        })
      );
      return store;
    };

    const submit = async (store: MaroniStore, currentPassword: string) => {
      const user = userEvent.setup();
      opened.store = store;
      render(fixture(), { store });
      const field = screen.getByLabelText("Current Password");

      await act(() => user.type(field, currentPassword));
      await act(() => user.type(screen.getByTestId("new-password"), NEW_PASSWORD));
      await act(() => user.type(screen.getByTestId("new-password-confirmation"), NEW_PASSWORD));
      await act(() => user.click(screen.getByRole("button", { name: "Update Password" })));

      return { user, field };
    };

    it("says at the field that the current password is wrong, until it is edited", async () => {
      const store = walletStore();

      const { user, field } = await submit(store, "not the password");

      await waitFor(() => expect(field).toBeInvalid());
      expect(field).toHaveAccessibleDescription("Wrong password.");
      expect(field).toHaveValue("not the password");
      expect(screen.getByRole("alert")).toHaveTextContent("Wrong password.");
      expect(mockToast).not.toHaveBeenCalled();
      expect(store.getState().errors).toEqual([]);
      expect(store.getState().accounts.seedPhrases).toEqual({
        [mockMnemonicAccount(0).seedFingerPrint]: encryptedMnemonic1,
      });

      await act(() => user.type(field, "!"));

      expect(field).toBeValid();
      expect(field).not.toHaveAccessibleDescription();
    });

    it("says at the field how long to wait after too many", async () => {
      const waitMessage = "Too many attempts. Try again in 1 minute. The password was not checked.";
      localStorage.setItem(
        PASSWORD_ATTEMPTS_STORAGE_KEY,
        JSON.stringify({ failedCount: 3, lockedUntilMs: Date.now() + 60_000 })
      );

      const { field } = await submit(walletStore(), "123123123");

      await waitFor(() => expect(field).toHaveAccessibleDescription(waitMessage));
      expect(field).toBeInvalid();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it("says the new password is in effect when storage kept it though the change failed", async () => {
      opened.outcome = "newInEffect";
      try {
        await submit(walletStore(), "123123123");

        await waitFor(() =>
          expect(mockToast).toHaveBeenCalledWith({
            description:
              "Your password changed, though Maroni could not confirm it in time. Use your new password from now on.",
            status: "success",
          })
        );
      } finally {
        opened.outcome = "changed";
      }
    });

    it("shows any other failure as a notice", async () => {
      // No account here is protected by a password.
      const { field } = await submit(makeStore(), "123123123");

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({
            status: "error",
            description: "No password-protected accounts found",
          })
        )
      );
      expect(field).toBeValid();
    });
  });
});

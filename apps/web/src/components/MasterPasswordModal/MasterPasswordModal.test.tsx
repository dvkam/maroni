import { mockMnemonicAccount, mockSocialAccount } from "@maroni/core";
import { PasswordWaitError } from "@maroni/crypto";
import { type CheckPassword } from "@maroni/state";

import { MasterPasswordModal } from "./MasterPasswordModal";
import { renderInModal, screen, userEvent, waitFor } from "../../testUtils";

const mockOnSubmit = vi.fn();

describe("<MasterPasswordModal />", () => {
  it("calls onSubmit with entered password when form is submitted", async () => {
    const user = userEvent.setup();
    await renderInModal(<MasterPasswordModal onSubmit={mockOnSubmit} />);

    await user.type(screen.getByLabelText("Password"), "testpassword");
    await waitFor(
      async () => {
        await user.click(screen.getByRole("button", { name: "Submit" }));
      },
      {
        timeout: 5000,
      }
    );

    await waitFor(() =>
      expect(mockOnSubmit).toHaveBeenCalledWith("testpassword", expect.any(Function))
    );
  });

  it("says at the field what the check of the password said, until the password is edited", async () => {
    const user = userEvent.setup();
    const wait = new PasswordWaitError(Date.now() + 60_000, Date.now());
    const onSubmit = vi.fn((_password: string | undefined, checkPassword: CheckPassword) =>
      checkPassword(async () => Promise.reject(wait)).catch(() => undefined)
    );
    await renderInModal(<MasterPasswordModal onSubmit={onSubmit} />);
    const field = screen.getByLabelText("Password");

    await user.type(field, "testpassword");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => expect(field).toBeInvalid());
    expect(field).toHaveAccessibleDescription(wait.message);
    expect(screen.getByRole("alert")).toHaveTextContent(wait.message);
    expect(field).toHaveValue("testpassword");

    await user.type(field, "!");

    expect(field).toBeValid();
    expect(field).not.toHaveAccessibleDescription();
  });

  it("shows validation error when submitting without a password", async () => {
    const user = userEvent.setup();
    await renderInModal(<MasterPasswordModal onSubmit={mockOnSubmit} />);

    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(mockOnSubmit).not.toHaveBeenCalled();
  });

  describe("when has defaultAccount", () => {
    it("shows social login button if defaultAccount is social", async () => {
      await renderInModal(
        <MasterPasswordModal defaultAccount={mockSocialAccount(0)} onSubmit={mockOnSubmit} />
      );

      await screen.findByTestId("social-login-button");
    });

    it("shows password input if defaultAccount is mnemonic", async () => {
      await renderInModal(
        <MasterPasswordModal defaultAccount={mockMnemonicAccount(0)} onSubmit={mockOnSubmit} />
      );

      await screen.findByLabelText("Password");
    });
  });
});

import { mockMnemonicAccount } from "@maroni/core";
import { PASSWORD_ATTEMPTS_STORAGE_KEY, encrypt } from "@maroni/crypto";
import {
  LAST_USE_KEY,
  NONCE_NAME,
  SESSION_GENERATION_KEY,
  TAB_SESSION_KEY,
  WRAPPED_NONCE_KEY,
  mockToast,
  unlockOrCreateUserNonce,
} from "@maroni/state";
import { backup, fileUploadMock } from "@maroni/test-utils";

import { ImportBackupTab } from "./ImportBackupTab";
import { act, fireEvent, render, screen, userEvent, waitFor } from "../../../testUtils";

vi.mock("../../../utils/persistor", () => ({
  persistor: null,
  setupPersistor: vi.fn(),
}));

vi.setConfig({ testTimeout: 15000 });

describe("<ImportBackupTab />", () => {
  it("next button is disabled if the file is not uploaded", () => {
    render(<ImportBackupTab />);

    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  describe("opens the correct master password modal", () => {
    it("for non-social account", async () => {
      const user = userEvent.setup();
      const file = fileUploadMock({
        "persist:accounts": JSON.stringify({
          defaultAccount:
            '{"type":"mnemonic","curve":"ed25519","pk":"********","address":{"type":"implicit","pkh":"pkh"},"derivationPath":"44\'/1729\'/0\'/0\'","derivationPathTemplate":"44\'/1729\'/?\'/0\'","seedFingerPrint":"seedFingerPrint","label":"label","isVerified":false}',
        }),
      });

      render(<ImportBackupTab />);

      await act(() => user.upload(screen.getByTestId("file-input"), file));

      const button = screen.getByRole("button", { name: "Next" });
      expect(button).toBeEnabled();

      await act(() => user.click(button));

      await screen.findByText("Confirm password");
      await screen.findByTestId("master-password");
    });

    it("for social account", async () => {
      const user = userEvent.setup();
      const file = fileUploadMock({
        "persist:accounts": JSON.stringify({
          defaultAccount:
            '{"type":"social","pk":"********","address":{"type":"implicit","pkh":"pkh"},"idp":"google","label":"label"}',
        }),
      });

      render(<ImportBackupTab />);

      await act(() => user.upload(screen.getByTestId("file-input"), file));

      const button = screen.getByRole("button", { name: "Next" });
      expect(button).toBeEnabled();

      await act(() => user.click(button));

      await screen.findByText("Confirm password");
      await screen.findByTestId("social-login-button");
    });
  });

  it("says at the password field that the file's password is wrong, until it is edited", async () => {
    const user = userEvent.setup();
    const file = fileUploadMock(backup);

    localStorage.setItem("persist:accounts", "existing accounts");
    localStorage.setItem("persist:root", "existing settings");
    localStorage.setItem("user_requirements_nonce", "existing nonce");
    const { store } = render(<ImportBackupTab />);

    await act(() => user.upload(screen.getByTestId("file-input"), file));

    const button = screen.getByRole("button", { name: "Next" });

    await act(() => user.click(button));

    const passwordInput = await screen.findByLabelText("Password");
    fireEvent.change(passwordInput, { target: { value: "invalid" } });
    await act(() => user.click(screen.getByText("Submit")));

    await waitFor(() => expect(passwordInput).toBeInvalid());
    expect(passwordInput).toHaveAccessibleDescription("Wrong password.");
    expect(passwordInput).toHaveValue("invalid");
    expect(mockToast).not.toHaveBeenCalled();
    expect(store.getState().errors).toEqual([]);
    expect(localStorage.getItem("persist:accounts")).toBe("existing accounts");
    expect(localStorage.getItem("persist:root")).toBe("existing settings");
    expect(localStorage.getItem("user_requirements_nonce")).toBe("existing nonce");

    await act(() => user.type(passwordInput, "!"));

    expect(passwordInput).toBeValid();
    expect(screen.queryByText("Wrong password.")).not.toBeInTheDocument();
  });

  it("checks the file's password apart from the count of the wallet in this browser", async () => {
    const user = userEvent.setup();
    // The wallet stored here is waiting after wrong passwords of its own.
    const walletCount = JSON.stringify({ failedCount: 5, lockedUntilMs: Date.now() + 300_000 });
    localStorage.setItem(PASSWORD_ATTEMPTS_STORAGE_KEY, walletCount);
    render(<ImportBackupTab />);

    await act(() => user.upload(screen.getByTestId("file-input"), fileUploadMock(backup)));
    await act(() => user.click(screen.getByRole("button", { name: "Next" })));
    const passwordInput = await screen.findByLabelText("Password");
    fireEvent.change(passwordInput, { target: { value: "invalid" } });
    await act(() => user.click(screen.getByText("Submit")));

    // Checked rather than refused, and not counted.
    await waitFor(() => expect(passwordInput).toHaveAccessibleDescription("Wrong password."));
    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBe(walletCount);
  });

  it.each(["missing nonce", "unreadable accounts"])(
    "keeps the existing wallet when the credential is correct but the backup has %s",
    async failure => {
      const user = userEvent.setup();
      const password = "test backup password";
      const key = "test persistence key";
      const account = mockMnemonicAccount(0);
      // A nonce wrapped with the backup's key, taken out of this browser's storage again.
      await unlockOrCreateUserNonce(key);
      const wrappedNonce = localStorage.getItem(WRAPPED_NONCE_KEY);
      localStorage.clear();
      sessionStorage.clear();
      const file = fileUploadMock({
        "persist:accounts": JSON.stringify({
          defaultAccount: JSON.stringify(account),
          seedPhrases: JSON.stringify({ [account.seedFingerPrint]: await encrypt(key, password) }),
          items: JSON.stringify("unreadable ciphertext"),
        }),
        [WRAPPED_NONCE_KEY]: failure === "missing nonce" ? null : wrappedNonce,
      });
      localStorage.setItem("persist:accounts", "existing accounts");
      localStorage.setItem("persist:root", "existing settings");
      localStorage.setItem(NONCE_NAME, "existing nonce");
      sessionStorage.setItem(NONCE_NAME, "current session");
      sessionStorage.setItem(TAB_SESSION_KEY, "current session id");
      localStorage.setItem(SESSION_GENERATION_KEY, "current session id");
      localStorage.setItem(LAST_USE_KEY, "1765620000000");
      render(<ImportBackupTab />);

      await act(() => user.upload(screen.getByTestId("file-input"), file));
      await act(() => user.click(screen.getByRole("button", { name: "Next" })));
      fireEvent.change(await screen.findByLabelText("Password"), { target: { value: password } });
      await act(() => user.click(screen.getByText("Submit")));

      await waitFor(() => {
        expect(localStorage.getItem("persist:accounts")).toBe("existing accounts");
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({ description: "Invalid backup file." })
        );
      });
      expect(screen.getByText("Confirm password")).toBeInTheDocument();
      expect(localStorage.getItem("persist:root")).toBe("existing settings");
      expect(localStorage.getItem(NONCE_NAME)).toBe("existing nonce");
      expect(sessionStorage.getItem(NONCE_NAME)).toBe("current session");
      // The session of this tab and of the others is left as it was.
      expect(sessionStorage.getItem(TAB_SESSION_KEY)).toBe("current session id");
      expect(localStorage.getItem(SESSION_GENERATION_KEY)).toBe("current session id");
      expect(localStorage.getItem(LAST_USE_KEY)).toBe("1765620000000");
    }
  );

  it("keeps the most recently selected backup when an earlier read finishes later", async () => {
    const user = userEvent.setup();
    const slowFile = new File([], "slow.json", { type: "application/json" });
    const { promise, resolve } = Promise.withResolvers<string>();
    Object.defineProperty(slowFile, "text", { value: () => promise });
    render(<ImportBackupTab />);

    await act(() => user.upload(screen.getByTestId("file-input"), slowFile));
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    await act(() => user.upload(screen.getByTestId("file-input"), fileUploadMock(null)));
    await screen.findByText("Invalid backup file.");
    await act(async () => {
      resolve(JSON.stringify(backup));
      await promise;
    });

    expect(screen.getByText("Invalid backup file.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  // TODO: add test for restoring the backup
  //   it("restores the backup", async () => {
  //     const user = userEvent.setup();

  //     const { store } = render(<ImportBackupTab />);
  //     const file = fileUploadMock(backup);

  //     const password = "qwerty123!!!Test00";
  //     await act(() => user.upload(screen.getByTestId("file-input"), file));

  //     const button = screen.getByRole("button", { name: "Next" });

  //     await act(() => user.click(button));

  //     const passwordInput = await screen.findByLabelText("Password");
  //     fireEvent.change(passwordInput, { target: { value: password } });
  //     await act(() => user.click(screen.getByText("Submit")));

  //     await waitFor(() => {
  //       console.log(store.getState().accounts);
  //     });

  //     await waitFor(() => expect(store.getState().accounts.items.length).toEqual(1));
  //   });
});

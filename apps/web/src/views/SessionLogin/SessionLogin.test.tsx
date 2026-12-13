import { mockMnemonicAccount, mockSocialAccount } from "@maroni/core";
import { PASSWORD_ATTEMPTS_STORAGE_KEY } from "@maroni/crypto";
import { clearStorageWithReload, mockToast } from "@maroni/state";
import { encryptedMnemonic1 } from "@maroni/test-utils";

import { SessionLogin } from "./SessionLogin";
import { act, render, screen, userEvent, waitFor } from "../../testUtils";
import { clearQueryCacheBeforeLeaving } from "../../utils/queryCache";
import { LOCK_REASON_KEY } from "../../utils/sessionExpiry";

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  clearStorageWithReload: vi.fn(),
}));

vi.mock("../../utils/queryCache", () => ({
  clearQueryCacheBeforeLeaving: vi.fn().mockResolvedValue(undefined),
}));

describe("<SessionLogin /> on a locked wallet", () => {
  afterEach(() => {
    localStorage.clear();
  });

  // The accounts record of a wallet whose default account signs in with Google. Only the
  // fields the login screen reads are plain; the rest of the record does not matter here.
  const socialWallet = JSON.stringify({ defaultAccount: JSON.stringify(mockSocialAccount(0)) });

  it.each(["maroni:persist:v1:accounts", "persist:accounts"])(
    "offers the default account's sign-in when the wallet is stored under %s",
    key => {
      localStorage.setItem(key, socialWallet);

      render(<SessionLogin />);

      expect(screen.queryByRole("form", { name: "Unlock wallet" })).not.toBeInTheDocument();
      expect(screen.getByTestId("social-login-button")).toBeVisible();
    }
  );

  it("asks for the password when the default account is not a social one", () => {
    localStorage.setItem(
      "maroni:persist:v1:accounts",
      JSON.stringify({ defaultAccount: JSON.stringify(mockMnemonicAccount(0)), seedPhrases: "{}" })
    );

    render(<SessionLogin />);

    expect(screen.getByRole("form", { name: "Unlock wallet" })).toBeVisible();
    expect(screen.queryByTestId("social-login-button")).not.toBeInTheDocument();
  });

  it.each([
    [
      { change: "passwordChanged", lostChanges: false },
      "Your password was changed in another tab. Unlock with your new password.",
    ],
    [{ ended: "idle" }, "Maroni locked after 15 minutes without use."],
    [{ ended: "lockedElsewhere" }, "Maroni was locked in another tab."],
  ])("says once why a tab locked itself: %o", async (reason, said) => {
    localStorage.setItem(
      "maroni:persist:v1:accounts",
      JSON.stringify({ defaultAccount: JSON.stringify(mockMnemonicAccount(0)), seedPhrases: "{}" })
    );
    // As the tab left it before its reload (../../utils/sessionExpiry.ts).
    sessionStorage.setItem(LOCK_REASON_KEY, JSON.stringify(reason));

    const { unmount } = render(<SessionLogin />);
    expect(screen.getByTestId("lock-screen-reason")).toHaveTextContent(said);
    // Heard once, from a status filled after the screen is there; the copy on screen is not
    // read a second time.
    expect(await screen.findByRole("status")).toHaveTextContent(said);
    expect(screen.getByTestId("lock-screen-reason")).toHaveAttribute("aria-hidden", "true");
    unmount();

    render(<SessionLogin />);
    expect(screen.getByTestId("lock-screen-reason")).toHaveTextContent(
      "You need to sign back in to use your wallet."
    );
    expect(screen.getByTestId("lock-screen-reason")).not.toHaveAttribute("aria-hidden");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("<SessionLogin /> with a wrong password", () => {
  const account = mockMnemonicAccount(0);

  // A stored wallet whose seed phrase is encrypted with the fixture password "123123123".
  const storeWallet = (seedPhrases: Record<string, unknown>) =>
    localStorage.setItem(
      "maroni:persist:v1:accounts",
      JSON.stringify({
        defaultAccount: JSON.stringify(account),
        seedPhrases: JSON.stringify(seedPhrases),
      })
    );

  const submit = async (password: string) => {
    const user = userEvent.setup();
    const { store } = render(<SessionLogin />);
    const field = screen.getByLabelText("Password");
    await act(() => user.type(field, password));
    await act(() => user.click(screen.getByRole("button", { name: "Unlock" })));
    return { user, store, field };
  };

  afterEach(() => {
    localStorage.clear();
  });

  it("says so under the field, which it marks invalid, until the password is edited", async () => {
    storeWallet({ [account.seedFingerPrint]: encryptedMnemonic1 });

    const { user, store, field } = await submit("not the password");

    await waitFor(() => expect(field).toBeInvalid());
    expect(field).toHaveAccessibleDescription("Wrong password.");
    expect(field).toHaveValue("not the password");
    expect(screen.getByRole("alert")).toHaveTextContent("Wrong password.");
    expect(screen.getByRole("alert")).not.toHaveAttribute("aria-live");
    // Said once, where the password is: no notice, and nothing in the error log.
    expect(mockToast).not.toHaveBeenCalled();
    expect(store.getState().errors).toEqual([]);

    await act(() => user.type(field, "!"));

    expect(field).toBeValid();
    expect(field).not.toHaveAccessibleDescription();
    expect(screen.getByRole("alert")).toHaveTextContent("");
  });

  it("says how long to wait in the same place", async () => {
    storeWallet({ [account.seedFingerPrint]: encryptedMnemonic1 });
    localStorage.setItem(
      PASSWORD_ATTEMPTS_STORAGE_KEY,
      JSON.stringify({ failedCount: 3, lockedUntilMs: Date.now() + 60_000 })
    );
    const waitMessage = "Too many attempts. Try again in 1 minute. The password was not checked.";

    const { field } = await submit("123123123");

    await waitFor(() => expect(field).toHaveAccessibleDescription(waitMessage));
    expect(field).toBeInvalid();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("shows a failure that is not about the password as a notice", async () => {
    storeWallet({});

    const { store, field } = await submit("123123123");

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "error",
          description: "Missing encrypted mnemonic for default account",
        })
      )
    );
    expect(store.getState().errors).toHaveLength(1);
    expect(field).toBeValid();
    expect(screen.getByRole("alert")).toHaveTextContent("");
  });
});

describe("<SessionLogin /> reset wallet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("clears cached wallet data before clearing localStorage and reloading, ignoring duplicate clicks", async () => {
    const { promise: clearing, resolve: finishClearing } = Promise.withResolvers<void>();
    vi.mocked(clearQueryCacheBeforeLeaving).mockReturnValueOnce(clearing);
    const user = userEvent.setup();

    render(<SessionLogin />);

    await user.click(screen.getByRole("button", { name: "Forgot password? Reset wallet" }));
    const confirmReset = screen.getByRole("button", { name: "Reset wallet" });
    const cancelReset = screen.getByRole("button", { name: "Cancel" });
    await user.click(confirmReset);

    expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);
    expect(clearStorageWithReload).not.toHaveBeenCalled();
    expect(confirmReset).toBeDisabled();
    expect(cancelReset).toBeDisabled();

    await user.click(confirmReset);
    await user.click(cancelReset);
    expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("reset-wallet-confirmation")).toBeVisible();

    finishClearing();
    await waitFor(() => expect(clearStorageWithReload).toHaveBeenCalledTimes(1));
  });

  it("still resets storage when clearing cached wallet data fails", async () => {
    vi.mocked(clearQueryCacheBeforeLeaving).mockRejectedValueOnce(new Error("Clearing failed"));
    const user = userEvent.setup();

    render(<SessionLogin />);

    await user.click(screen.getByRole("button", { name: "Forgot password? Reset wallet" }));
    await user.click(screen.getByRole("button", { name: "Reset wallet" }));

    await waitFor(() => expect(clearStorageWithReload).toHaveBeenCalledTimes(1));
  });
});

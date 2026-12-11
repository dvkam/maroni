import { mockMnemonicAccount, mockSocialAccount } from "@maroni/core";
import { clearStorageWithReload } from "@maroni/state";

import { SessionLogin } from "./SessionLogin";
import { render, screen, userEvent, waitFor } from "../../testUtils";
import { clearQueryCacheBeforeLeaving } from "../../utils/queryCache";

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

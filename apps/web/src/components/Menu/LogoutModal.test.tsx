import { WalletClient, logout } from "@maroni/state";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";

import { LogoutModal } from "./LogoutModal";
import { renderInModal, screen, userEvent, waitFor } from "../../testUtils";
import { handleRemoveDefaultAccount } from "../AccountSelectorModal/RemoveAccountModal";

const browserStorage = window.localStorage;

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  logout: vi.fn(),
}));
vi.mock("../../utils/persistor", () => ({
  persistor: { pause: vi.fn() },
  setupPersistor: vi.fn(),
}));
// The end of the tab's session around the sign-out is tested in utils/sessionExpiry.test.ts; here
// the sign-out runs as often as the tests ask, and no input is refused afterwards.
vi.mock("../../utils/sessionExpiry", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("../../utils/sessionExpiry")),
  signOutOfTab: vi.fn(async (logout: () => Promise<void>) => logout()),
}));

describe("<LogoutModal />", () => {
  it("renders correctly", async () => {
    await renderInModal(<LogoutModal />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Log out" })).toBeVisible();
    });

    expect(
      screen.getByText(
        "Make sure your mnemonic phrase is securely saved. Losing this phrase could result in permanent loss of access to your data."
      )
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Log out" })).toBeVisible();
  });

  it("calls logout function with persistor when logout button is clicked", async () => {
    const user = userEvent.setup();
    await renderInModal(<LogoutModal />);

    await user.click(screen.getByRole("button", { name: "Log out" }));

    expect(logout).toHaveBeenCalled();
  });

  it.each(["Sign Out", "Remove & off-board"] as const)(
    "clears persisted wallet state during %s",
    async action => {
      const mockedStorage = window.localStorage;
      Object.defineProperty(window, "localStorage", { value: browserStorage });
      mockWindowLocation();
      window.location.replace = vi.fn();
      const destroy = vi.spyOn(WalletClient, "destroy").mockResolvedValue(undefined);
      const { logout: actualLogout } = await vi.importActual<{ logout: typeof logout }>(
        "@maroni/state"
      );
      vi.mocked(logout).mockImplementation(actualLogout);

      try {
        localStorage.setItem("persist:root", "wallet-data");
        if (action === "Sign Out") {
          const user = userEvent.setup();
          await renderInModal(<LogoutModal />);
          await user.click(screen.getByRole("button", { name: "Log out" }));
        } else {
          await handleRemoveDefaultAccount();
        }
        await waitFor(() => expect(window.location.replace).toHaveBeenCalledWith("/"));
        expect(localStorage.getItem("persist:root")).toBeNull();
      } finally {
        browserStorage.clear();
        destroy.mockRestore();
        restoreOriginalWindowLocation();
        Object.defineProperty(window, "localStorage", { value: mockedStorage });
      }
    }
  );
});

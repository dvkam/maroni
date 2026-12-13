import { mockImplicitAccount } from "@maroni/core";
import {
  getButtonByName,
  mockWindowLocation,
  restoreOriginalWindowLocation,
} from "@maroni/test-utils";

// Loaded once before the tests, so that their fresh loads below only run the code again and do
// not transform it, which takes longer than a test may.
import "./Menu";
import "../../testUtils";

// Lock Maroni in the menu, through the real end of the tab's session (../../utils/sessionExpiry.ts).
// A session ends once per page, and refuses all input until the page leaves; so every test loads
// the menu and everything under it afresh, as a page load does, and the page leaves after it.

const { clearQueryCacheBeforeLeaving } = vi.hoisted(() => ({
  clearQueryCacheBeforeLeaving: vi.fn<() => Promise<void>>(),
}));

vi.mock("../../utils/queryCache", () => ({
  clearQueryCacheBeforeLeaving,
  clearQueryCacheOfLockedWallet: vi.fn(),
}));

vi.mock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useColorMode: () => ({ colorMode: "light", toggleColorMode: vi.fn(), setColorMode: vi.fn() }),
}));

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useDownloadBackupFile: vi.fn(),
  walletKit: { core: {}, getActiveSessions: vi.fn() },
  createWalletKit: vi.fn(),
}));

const LOCK_MARONI = "Lock Maroni";
const account = mockImplicitAccount(0);

/** A page load: the menu of an unlocked, verified wallet, with every module loaded afresh. */
const loadMenu = async () => {
  vi.resetModules();
  const [{ Menu }, { renderInDrawer, userEvent }, { accountsActions, addTestAccount, makeStore }] =
    await Promise.all([import("./Menu"), import("../../testUtils"), import("@maroni/state")]);
  const store = makeStore();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
  await renderInDrawer(<Menu onWalletConnect={vi.fn()} />, store);
  return userEvent.setup();
};

beforeEach(() => {
  mockWindowLocation();
  clearQueryCacheBeforeLeaving.mockResolvedValue(undefined);
});

afterEach(() => {
  // The page leaves: it stops refusing input.
  window.dispatchEvent(new Event("pagehide"));
  restoreOriginalWindowLocation();
});

describe("Lock Maroni in the menu", () => {
  it("clears the session and the cached wallet data before reloading the window", async () => {
    const { promise: clearing, resolve: finishClearing } = Promise.withResolvers<void>();
    clearQueryCacheBeforeLeaving.mockReturnValueOnce(clearing);
    const user = await loadMenu();
    const lockButton = getButtonByName(LOCK_MARONI);

    await user.click(lockButton);

    expect(window.sessionStorage.clear).toHaveBeenCalled();
    expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);
    expect(window.location.reload).not.toHaveBeenCalled();
    expect(lockButton).toBeDisabled();

    // A second press locks nothing more.
    await user.click(lockButton);
    expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);

    finishClearing();
    await vi.waitFor(() => expect(window.location.reload).toHaveBeenCalledTimes(1));
  });

  it("still reloads the window when clearing the cached wallet data fails", async () => {
    clearQueryCacheBeforeLeaving.mockRejectedValueOnce(new Error("Clearing failed"));
    const user = await loadMenu();

    await user.click(getButtonByName(LOCK_MARONI));

    expect(window.sessionStorage.clear).toHaveBeenCalled();
    // The page leaves for the lock screen all the same.
    await vi.waitFor(() => expect(window.location.reload).toHaveBeenCalledTimes(1));
  });
});

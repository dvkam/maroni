import { DynamicDisclosureProvider } from "@maroni/components";
import { mockImplicitAccount } from "@maroni/core";
import {
  accountsActions,
  addTestAccount,
  createWalletKit,
  makeStore,
  walletKit,
} from "@maroni/state";

import { App } from "./App";
import { act, render, screen, userEvent, waitFor } from "../../testUtils";

vi.mock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useBreakpointValue: vi.fn(map => map["lg"]),
}));

vi.mock("@maroni/state", async () => {
  const mockedEmitter = {
    removeAllListeners: vi.fn(),
  };
  return {
    ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
    walletKit: {
      core: {},
      metadata: {
        name: "Umami Wallet",
        description: "Umami Wallet with WalletConnect",
        url: "https://umamiwallet.com",
        icons: ["https://umamiwallet.com/assets/favicon-32-45gq0g6M.png"],
      },
      on: vi.fn().mockReturnValue(mockedEmitter),
      off: vi.fn(),
      getActiveSessions: vi.fn(),
      pair: vi.fn(),
    },
    createWalletKit: vi.fn(),
  };
});

describe("<App />", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders welcome screen for a new user", () => {
    render(<App />);

    expect(screen.getByTestId("welcome-view")).toBeVisible();
    expect(screen.queryByTestId("signed-in-layout")).not.toBeInTheDocument();
  });

  it("renders signed-in layout for an existing user", async () => {
    const store = makeStore();
    addTestAccount(store, mockImplicitAccount(0));

    await act(async () => {
      render(<App />, { store });
      await import("./AuthenticatedApp");
    });

    expect(await screen.findByTestId("signed-in-layout")).toBeVisible();
    expect(screen.queryByTestId("welcome-view")).not.toBeInTheDocument();
  });

  it("initializes WalletConnect before pairing from the Apps drawer on a fresh start", async () => {
    const user = userEvent.setup();
    const store = makeStore();
    addTestAccount(store, mockImplicitAccount(0));
    store.dispatch(accountsActions.setAlerts({ key: "isExtensionsWarningShown", value: true }));
    store.dispatch(accountsActions.setAlerts({ key: "isSocialLoginWarningShown", value: true }));
    const originalIndexedDb = globalThis.indexedDB;
    const databases = vi.fn().mockResolvedValue([]);
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: { databases } });
    vi.spyOn(navigator.clipboard, "readText").mockResolvedValue("wc:test");
    vi.mocked(walletKit.getActiveSessions).mockReturnValue({});

    try {
      await act(async () => {
        render(
          <DynamicDisclosureProvider>
            <App />
          </DynamicDisclosureProvider>,
          { store }
        );
        await import("./AuthenticatedApp");
      });

      expect(await screen.findByTestId("signed-in-layout")).toBeVisible();
      await waitFor(() => expect(databases).toHaveBeenCalled());
      expect(createWalletKit).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: "Open menu" }));
      await user.click(await screen.findByRole("button", { name: "Apps" }));
      await user.click(screen.getByText("Connect", { selector: "button" }));

      expect(createWalletKit).toHaveBeenCalledTimes(1);
      expect(walletKit.on).toHaveBeenCalledWith("session_proposal", expect.any(Function));
      expect(walletKit.pair).toHaveBeenCalledWith({ uri: "wc:test" });
      expect(vi.mocked(walletKit.on).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(walletKit.pair).mock.invocationCallOrder[0]!
      );
    } finally {
      Object.defineProperty(globalThis, "indexedDB", {
        configurable: true,
        value: originalIndexedDb,
      });
    }
  });
});

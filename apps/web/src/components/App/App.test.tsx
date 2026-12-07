import { DynamicDisclosureProvider } from "@maroni/components";
import { mockImplicitAccount } from "@maroni/core";
import {
  accountsActions,
  addTestAccount,
  createWalletKit,
  makeStore,
  networksActions,
  walletKit,
} from "@maroni/state";
import { EtherlinkMichelsonNetworks, MAINNET } from "@maroni/tezos";
import { WcErrorCode } from "@maroni/utils";
import { type WalletKitTypes } from "@reown/walletkit";

import { App } from "./App";
import { act, render, screen, userEvent, waitFor } from "../../testUtils";
import { store as appStore } from "../../utils/store";

vi.mock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useBreakpointValue: vi.fn(map => map["lg"]),
}));

vi.mock("../WalletConnect/SessionProposalModal", () => ({
  SessionProposalModal: () => <div>WalletConnect proposal</div>,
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
      rejectSession: vi.fn(),
      respondSessionRequest: vi.fn(),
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

  it("keeps WalletConnect subscriptions across the layer switch and rejects read-only requests", async () => {
    addTestAccount(appStore, mockImplicitAccount(0));
    appStore.dispatch(accountsActions.setAlerts({ key: "isExtensionsWarningShown", value: true }));
    const storageKey = "wc@2:client:0.3//session";
    localStorage.setItem(storageKey, JSON.stringify([{ expiry: Date.now() / 1000 + 60 }]));
    vi.mocked(walletKit.getActiveSessions).mockReturnValue({});
    await import("./AuthenticatedApp");
    const { unmount } = render(
      <DynamicDisclosureProvider>
        <App />
      </DynamicDisclosureProvider>,
      { store: appStore }
    );
    try {
      await waitFor(() => expect(walletKit.on).toHaveBeenCalledTimes(3));
      const callbacks = vi.mocked(walletKit.on).mock.calls;
      const receiveProposal = callbacks.find(([event]) => event === "session_proposal")?.[1] as
        | ((proposal: WalletKitTypes.SessionProposal) => void)
        | undefined;
      const receiveRequest = callbacks.find(([event]) => event === "session_request")?.[1] as
        | ((request: WalletKitTypes.SessionRequest) => void)
        | undefined;
      expect(receiveProposal).toBeDefined();
      expect(receiveRequest).toBeDefined();
      act(() =>
        receiveProposal?.({
          id: 41,
          params: { requiredNamespaces: { "tezos:mainnet": {} }, optionalNamespaces: {} },
        } as unknown as WalletKitTypes.SessionProposal)
      );
      await screen.findByText("WalletConnect proposal");
      act(() => {
        appStore.dispatch(networksActions.setCurrent(EtherlinkMichelsonNetworks[0]!));
      });
      await screen.findByRole("heading", { name: "Etherlink Michelson Mainnet" });
      const unsupported = {
        code: WcErrorCode.UNSUPPORTED_CHAINS,
        message: "dApp connections are unavailable on Etherlink Michelson.",
      };
      expect(walletKit.rejectSession).toHaveBeenCalledWith({ id: 41, reason: unsupported });
      act(() => receiveRequest?.({ id: 42, topic: "test-topic" } as WalletKitTypes.SessionRequest));
      await waitFor(() =>
        expect(walletKit.respondSessionRequest).toHaveBeenCalledWith({
          topic: "test-topic",
          response: {
            id: 42,
            jsonrpc: "2.0",
            error: unsupported,
          },
        })
      );
      act(() => {
        appStore.dispatch(networksActions.setCurrent(MAINNET));
      });
      await screen.findByTestId("signed-in-layout");
      expect(createWalletKit).toHaveBeenCalledTimes(1);
      expect(walletKit.on).toHaveBeenCalledTimes(3);
      expect(walletKit.off).not.toHaveBeenCalled();
    } finally {
      unmount();
      appStore.dispatch({ type: "RESET_ALL" });
      localStorage.removeItem(storageKey);
    }
  });
});

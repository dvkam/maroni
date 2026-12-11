import { createWalletKit, walletKit } from "@maroni/state";
import { WcErrorCode } from "@maroni/utils";
import { type WalletKitTypes } from "@reown/walletkit";

import { WalletConnectProvider, useOnWalletConnect } from "./WalletConnectProvider";
import { render, screen, userEvent, waitFor } from "../../testUtils";

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  createWalletKit: vi.fn().mockResolvedValue(undefined),
  walletKit: {
    on: vi.fn(),
    off: vi.fn(),
    pair: vi.fn(),
    rejectSession: vi.fn(),
  },
}));

const Connect = () => {
  const onWalletConnect = useOnWalletConnect();
  return <button onClick={() => void onWalletConnect("wc:test")}>Connect</button>;
};

describe("WalletConnectProvider", () => {
  const databases = vi.fn();
  const open = vi.fn();
  const originalIndexedDb = globalThis.indexedDB;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: { databases, open },
    });
    databases.mockResolvedValue([]);
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: originalIndexedDb,
    });
  });

  it("initializes on the first pairing request when there is no stored state", async () => {
    const user = userEvent.setup();
    render(
      <WalletConnectProvider>
        <Connect />
      </WalletConnectProvider>
    );
    await waitFor(() => expect(databases).toHaveBeenCalled());
    expect(createWalletKit).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Connect" }));

    expect(createWalletKit).toHaveBeenCalledTimes(1);
    expect(walletKit.on).toHaveBeenCalledWith("session_proposal", expect.any(Function));
    expect(walletKit.pair).toHaveBeenCalledWith({ uri: "wc:test" });
  });

  const setIndexedDbState = (entries: Record<string, { expiry: number; active?: boolean }[]>) => {
    databases.mockResolvedValue([{ name: "WALLET_CONNECT_V2_INDEXED_DB" }]);
    const read = vi.fn((key: string) => {
      const value = entries[key];
      const readRequest = {
        result: value === undefined ? undefined : JSON.stringify(value),
        onsuccess: () => {},
      };
      queueMicrotask(() => readRequest.onsuccess());
      return readRequest;
    });
    const openRequest = {
      result: {
        objectStoreNames: { contains: () => true },
        transaction: () => ({ objectStore: () => ({ get: read }) }),
        close: vi.fn(),
      },
      onsuccess: () => {},
    };
    open.mockImplementation(() => {
      queueMicrotask(() => openRequest.onsuccess());
      return openRequest;
    });
    return read;
  };

  it("initializes on mount when restoring stored WalletConnect state", async () => {
    const read = setIndexedDbState({
      "wc@2:client:0.3:session": [{ expiry: Date.now() / 1000 + 60 }],
    });
    const { unmount } = render(<WalletConnectProvider />);

    await waitFor(() => expect(walletKit.on).toHaveBeenCalledTimes(3));
    expect(read).toHaveBeenCalledWith("wc@2:client:0.3:session");
    expect(createWalletKit).toHaveBeenCalledTimes(1);
    expect(walletKit.pair).not.toHaveBeenCalled();
    unmount();
    expect(walletKit.off).toHaveBeenCalledTimes(3);
  });

  it("initializes on mount when an active pairing remains without a session", async () => {
    const read = setIndexedDbState({
      "wc@2:client:0.3:session": [],
      "wc@2:core:0.3:pairing": [{ active: true, expiry: Date.now() / 1000 + 60 }],
    });
    render(<WalletConnectProvider />);

    await waitFor(() => expect(createWalletKit).toHaveBeenCalledTimes(1));
    expect(read).toHaveBeenCalledWith("wc@2:core:0.3:pairing");
  });

  it.each([
    ["empty", {}],
    ["expired sessions", { "wc@2:client:0.3:session": [{ expiry: 0 }] }],
    [
      "inactive pairings",
      {
        "wc@2:client:0.3:session": [],
        "wc@2:core:0.3:pairing": [{ active: false, expiry: Date.now() / 1000 + 60 }],
      },
    ],
  ])("does not initialize when the SDK database has %s", async (_case, entries) => {
    const read = setIndexedDbState(entries);
    localStorage.setItem("walletconnect unrelated", "1");
    render(<WalletConnectProvider />);

    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(createWalletKit).not.toHaveBeenCalled();
  });

  it("restores active sessions saved to localStorage", async () => {
    localStorage.setItem(
      "wc@2:client:0.3//session",
      JSON.stringify([{ expiry: Date.now() / 1000 + 60 }])
    );
    render(<WalletConnectProvider />);

    await waitFor(() => expect(createWalletKit).toHaveBeenCalledTimes(1));
    expect(open).not.toHaveBeenCalled();
  });

  it("tells the dApp that Maroni supports one required network per proposal", async () => {
    const user = userEvent.setup();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <WalletConnectProvider>
        <Connect />
      </WalletConnectProvider>
    );
    await waitFor(() => expect(databases).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Connect" }));
    const receiveProposal = vi
      .mocked(walletKit.on)
      .mock.calls.find(([event]) => event === "session_proposal")?.[1] as
      | ((proposal: WalletKitTypes.SessionProposal) => void)
      | undefined;
    expect(receiveProposal).toBeDefined();

    receiveProposal?.({
      id: 7,
      params: {
        requiredNamespaces: { "tezos:mainnet": {}, "tezos:ghostnet": {} },
        optionalNamespaces: {},
      },
    } as unknown as WalletKitTypes.SessionProposal);

    await waitFor(() =>
      expect(walletKit.rejectSession).toHaveBeenCalledWith({
        id: 7,
        reason: {
          code: WcErrorCode.UNSUPPORTED_CHAINS,
          message: expect.stringContaining(
            "Maroni supports only one network per request, got required networks: tezos:mainnet,tezos:ghostnet"
          ),
        },
      })
    );
  });
});

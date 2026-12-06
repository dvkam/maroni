import { createWalletKit, walletKit } from "@umami/state";

import { WalletConnectProvider, useOnWalletConnect } from "./WalletConnectProvider";
import { render, screen, userEvent, waitFor } from "../../testUtils";

jest.mock("@umami/state", () => ({
  ...jest.requireActual("@umami/state"),
  createWalletKit: jest.fn().mockResolvedValue(undefined),
  walletKit: {
    on: jest.fn(),
    off: jest.fn(),
    pair: jest.fn(),
  },
}));

const Connect = () => {
  const onWalletConnect = useOnWalletConnect();
  return <button onClick={() => void onWalletConnect("wc:test")}>Connect</button>;
};

describe("WalletConnectProvider", () => {
  const databases = jest.fn();
  const open = jest.fn();
  const originalIndexedDb = globalThis.indexedDB;

  beforeEach(() => {
    jest.clearAllMocks();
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

  const setIndexedDbSessions = (sessions: { expiry: number }[]) => {
    databases.mockResolvedValue([{ name: "WALLET_CONNECT_V2_INDEXED_DB" }]);
    const readRequest = { result: JSON.stringify(sessions), onsuccess: () => {} };
    const read = jest.fn(() => {
      queueMicrotask(() => readRequest.onsuccess());
      return readRequest;
    });
    const openRequest = {
      result: {
        objectStoreNames: { contains: () => true },
        transaction: () => ({ objectStore: () => ({ get: read }) }),
        close: jest.fn(),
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
    const read = setIndexedDbSessions([{ expiry: Date.now() / 1000 + 60 }]);
    const { unmount } = render(<WalletConnectProvider />);

    await waitFor(() => expect(walletKit.on).toHaveBeenCalledTimes(3));
    expect(read).toHaveBeenCalledWith("wc@2:client:0.3:session");
    expect(createWalletKit).toHaveBeenCalledTimes(1);
    expect(walletKit.pair).not.toHaveBeenCalled();
    unmount();
    expect(walletKit.off).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["empty", []],
    ["expired", [{ expiry: 0 }]],
  ])("does not initialize when the SDK database has %s sessions", async (_case, sessions) => {
    const read = setIndexedDbSessions(sessions);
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
});

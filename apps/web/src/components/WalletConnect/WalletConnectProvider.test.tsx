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
  const originalIndexedDb = globalThis.indexedDB;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: { databases } });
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

  it("initializes on mount when restoring stored WalletConnect state", async () => {
    databases.mockResolvedValue([{ name: "WALLET_CONNECT_V2_INDEXED_DB" }]);
    const { unmount } = render(<WalletConnectProvider />);

    await waitFor(() => expect(walletKit.on).toHaveBeenCalledTimes(3));
    expect(createWalletKit).toHaveBeenCalledTimes(1);
    expect(walletKit.pair).not.toHaveBeenCalled();
    unmount();
    expect(walletKit.off).toHaveBeenCalledTimes(3);
  });
});

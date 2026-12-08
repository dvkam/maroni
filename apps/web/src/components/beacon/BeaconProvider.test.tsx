import { type WalletRequestOutputMessage } from "@ecadlabs/beacon-wallet";
import { WalletClient, mockToast } from "@maroni/state";

import { BeaconProvider } from "./BeaconProvider";
import { useHandleBeaconMessage } from "./useHandleBeaconMessage";
import { render, waitFor } from "../../testUtils";

vi.mock("./useHandleBeaconMessage", () => ({
  useHandleBeaconMessage: vi.fn(),
}));

const PEER_KEY = "beacon:communication-peers-wallet";
const storePeer = () => localStorage.setItem(PEER_KEY, JSON.stringify([{ publicKey: "peer" }]));

describe("<BeaconProvider />", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    storePeer();
  });

  it("connects once on mount, uses the latest handler on rerender, and preserves pairings on unmount", async () => {
    const firstHandler = vi.fn();
    const secondHandler = vi.fn();
    vi.mocked(useHandleBeaconMessage).mockReturnValue(firstHandler);

    let registeredCallback: ((message: WalletRequestOutputMessage) => unknown) | undefined;
    const initSpy = vi.spyOn(WalletClient, "init").mockResolvedValue("p2p" as never);
    const connectSpy = vi.spyOn(WalletClient, "connect").mockImplementation(cb => {
      registeredCallback = cb as (message: WalletRequestOutputMessage) => unknown;
      return Promise.resolve();
    });
    const destroySpy = vi.spyOn(WalletClient, "destroy").mockResolvedValue(undefined);

    const { rerender, unmount } = render(
      <BeaconProvider>
        <div>child</div>
      </BeaconProvider>
    );

    await waitFor(() => {
      expect(initSpy).toHaveBeenCalledTimes(1);
      expect(connectSpy).toHaveBeenCalledTimes(1);
    });

    vi.mocked(useHandleBeaconMessage).mockReturnValue(secondHandler);
    rerender(
      <BeaconProvider>
        <div>child updated</div>
      </BeaconProvider>
    );

    expect(initSpy).toHaveBeenCalledTimes(1);
    expect(connectSpy).toHaveBeenCalledTimes(1);

    const fakeMessage = { id: "msg-1" } as unknown as WalletRequestOutputMessage;
    registeredCallback?.(fakeMessage);
    expect(firstHandler).not.toHaveBeenCalled();
    expect(secondHandler).toHaveBeenCalledWith(fakeMessage);

    unmount();
    expect(destroySpy).not.toHaveBeenCalled();

    registeredCallback?.({ id: "msg-after-unmount" } as unknown as WalletRequestOutputMessage);
    expect(secondHandler).toHaveBeenCalledTimes(1);
  });

  it("reconnects cleanly after destroy() and across session lock/unlock remounts", async () => {
    const handler = vi.fn();
    vi.mocked(useHandleBeaconMessage).mockReturnValue(handler);

    let activeDestroyed = false;
    const initSpy = vi.spyOn(WalletClient, "init").mockImplementation(() => {
      activeDestroyed = false;
      return Promise.resolve("p2p" as never);
    });
    const connectSpy = vi.spyOn(WalletClient, "connect").mockImplementation(cb => {
      if (activeDestroyed) {
        return Promise.resolve();
      }
      cb({ id: "permission-req-1" } as unknown as WalletRequestOutputMessage, {} as never);
      return Promise.resolve();
    });
    const destroySpy = vi.spyOn(WalletClient, "destroy").mockImplementation(() => {
      activeDestroyed = true;
      return Promise.resolve();
    });

    await WalletClient.destroy();
    expect(destroySpy).toHaveBeenCalledTimes(1);

    const firstSession = render(
      <BeaconProvider>
        <div>active session</div>
      </BeaconProvider>
    );

    await waitFor(() => {
      expect(initSpy).toHaveBeenCalledTimes(1);
      expect(connectSpy).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledTimes(1);
    });

    // Session lock unmounts BeaconProvider without wiping pairings
    firstSession.unmount();
    expect(destroySpy).toHaveBeenCalledTimes(1);

    // Unlocking mounts BeaconProvider again
    const secondSession = render(
      <BeaconProvider>
        <div>unlocked session</div>
      </BeaconProvider>
    );

    await waitFor(() => {
      expect(initSpy).toHaveBeenCalledTimes(2);
      expect(connectSpy).toHaveBeenCalledTimes(2);
      expect(handler).toHaveBeenCalledTimes(2);
    });

    secondSession.unmount();
    expect(destroySpy).toHaveBeenCalledTimes(1);
  });

  it("does not call connect() when unmounted before init() resolves", async () => {
    const handler = vi.fn();
    vi.mocked(useHandleBeaconMessage).mockReturnValue(handler);

    let resolveInit: (() => void) | undefined;
    const initSpy = vi.spyOn(WalletClient, "init").mockImplementation(
      () =>
        new Promise(resolve => {
          resolveInit = () => resolve("p2p" as never);
        })
    );
    const connectSpy = vi.spyOn(WalletClient, "connect").mockResolvedValue(undefined);
    const destroySpy = vi.spyOn(WalletClient, "destroy").mockResolvedValue(undefined);

    const { unmount } = render(
      <BeaconProvider>
        <div>mounting</div>
      </BeaconProvider>
    );

    await waitFor(() => {
      expect(initSpy).toHaveBeenCalledTimes(1);
    });

    unmount();
    expect(destroySpy).not.toHaveBeenCalled();

    resolveInit?.();
    await Promise.resolve();
    expect(connectSpy).not.toHaveBeenCalled();
  });

  it("does not open the relay while no dApp is paired", async () => {
    localStorage.clear();
    vi.mocked(useHandleBeaconMessage).mockReturnValue(vi.fn());
    const initSpy = vi.spyOn(WalletClient, "init").mockResolvedValue("p2p" as never);
    const connectSpy = vi.spyOn(WalletClient, "connect").mockResolvedValue(undefined);

    render(
      <BeaconProvider>
        <div>child</div>
      </BeaconProvider>
    );
    await Promise.resolve();

    expect(initSpy).not.toHaveBeenCalled();
    expect(connectSpy).not.toHaveBeenCalled();
  });

  it("opens the relay once when pairing starts and reuses it for later pairings", async () => {
    localStorage.clear();
    vi.mocked(useHandleBeaconMessage).mockReturnValue(vi.fn());
    const initSpy = vi.spyOn(WalletClient, "init").mockResolvedValue("p2p" as never);
    const connectSpy = vi.spyOn(WalletClient, "connect").mockResolvedValue(undefined);
    const registerSpy = vi.spyOn(WalletClient, "registerLazyStart");

    render(
      <BeaconProvider>
        <div>child</div>
      </BeaconProvider>
    );
    await Promise.resolve();
    expect(initSpy).not.toHaveBeenCalled();
    expect(registerSpy).toHaveBeenCalledTimes(1);

    const start = registerSpy.mock.calls[0]![0];
    await start();
    await start();

    expect(initSpy).toHaveBeenCalledTimes(1);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it("opens the relay when another tab stores a peer", async () => {
    localStorage.clear();
    vi.mocked(useHandleBeaconMessage).mockReturnValue(vi.fn());
    const initSpy = vi.spyOn(WalletClient, "init").mockResolvedValue("p2p" as never);
    const connectSpy = vi.spyOn(WalletClient, "connect").mockResolvedValue(undefined);

    render(
      <BeaconProvider>
        <div>child</div>
      </BeaconProvider>
    );
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated", newValue: "x" }));
    await Promise.resolve();
    expect(initSpy).not.toHaveBeenCalled();

    storePeer();
    window.dispatchEvent(new StorageEvent("storage", { key: PEER_KEY }));

    await waitFor(() => {
      expect(initSpy).toHaveBeenCalledTimes(1);
      expect(connectSpy).toHaveBeenCalledTimes(1);
    });
  });

  it("reports a failed start for a stored peer and retries on the next pairing", async () => {
    vi.mocked(useHandleBeaconMessage).mockReturnValue(vi.fn());
    const initSpy = vi
      .spyOn(WalletClient, "init")
      .mockRejectedValueOnce(new Error("relay down"))
      .mockResolvedValue("p2p" as never);
    const connectSpy = vi.spyOn(WalletClient, "connect").mockResolvedValue(undefined);
    const registerSpy = vi.spyOn(WalletClient, "registerLazyStart");

    render(
      <BeaconProvider>
        <div>child</div>
      </BeaconProvider>
    );

    await waitFor(() => {
      expect(initSpy).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ description: "Failed to connect to Beacon: relay down" })
      );
    });

    await registerSpy.mock.calls[0]![0]();

    expect(initSpy).toHaveBeenCalledTimes(2);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it("stops serving lazy starts after unmount", async () => {
    localStorage.clear();
    vi.mocked(useHandleBeaconMessage).mockReturnValue(vi.fn());
    const initSpy = vi.spyOn(WalletClient, "init").mockResolvedValue("p2p" as never);
    vi.spyOn(WalletClient, "connect").mockResolvedValue(undefined);

    const { unmount } = render(
      <BeaconProvider>
        <div>child</div>
      </BeaconProvider>
    );
    unmount();
    window.dispatchEvent(new StorageEvent("storage", { key: PEER_KEY }));
    storePeer();
    window.dispatchEvent(new StorageEvent("storage", { key: PEER_KEY }));
    await Promise.resolve();

    expect(initSpy).not.toHaveBeenCalled();
  });
});

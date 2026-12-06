import { type WalletRequestOutputMessage } from "@ecadlabs/beacon-wallet";
import { WalletClient } from "@maroni/state";

import { BeaconProvider } from "./BeaconProvider";
import { useHandleBeaconMessage } from "./useHandleBeaconMessage";
import { render, waitFor } from "../../mocks/testUtils";

vi.mock("./useHandleBeaconMessage", () => ({
  useHandleBeaconMessage: vi.fn(),
}));

describe("<BeaconProvider />", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it("reconnects cleanly after logged-out destroy() and across unmount/remount", async () => {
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

    // Simulate logged-out route calling WalletClient.destroy() before onboarding
    await WalletClient.destroy();
    expect(destroySpy).toHaveBeenCalledTimes(1);

    const firstRender = render(
      <BeaconProvider>
        <div>logged in</div>
      </BeaconProvider>
    );

    await waitFor(() => {
      expect(initSpy).toHaveBeenCalledTimes(1);
      expect(connectSpy).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledTimes(1);
    });

    // Transient unmount (e.g., removing one of multiple accounts) must not wipe pairings
    firstRender.unmount();
    expect(destroySpy).toHaveBeenCalledTimes(1);

    const secondRender = render(
      <BeaconProvider>
        <div>logged in again</div>
      </BeaconProvider>
    );

    await waitFor(() => {
      expect(initSpy).toHaveBeenCalledTimes(2);
      expect(connectSpy).toHaveBeenCalledTimes(2);
      expect(handler).toHaveBeenCalledTimes(2);
    });

    secondRender.unmount();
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
});

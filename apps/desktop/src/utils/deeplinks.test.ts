import { handleDeeplinksWith, listenToDeeplinks, resetDeeplinks } from "./deeplinks";

// The main process's side of the bridge: it hands each link to the listener the page registered.
const mainProcess = () => {
  let listener: ((url: string) => void) | null = null;
  return {
    bridge: {
      onDeeplink: vi.fn((callback: (url: string) => void) => {
        listener = callback;
      }),
    },
    send: (url: string) => listener?.(url),
  };
};

const BEACON_LINK = "maroni://?type=tzip10&data=payload";

afterEach(() => {
  resetDeeplinks();
});

describe("deep links", () => {
  it("are held while the wallet is locked, the latest one, and handed over once it opens", () => {
    const { bridge, send } = mainProcess();
    listenToDeeplinks(bridge);

    send("maroni://?type=tzip10&data=first");
    send(BEACON_LINK);
    const handler = vi.fn();
    handleDeeplinksWith(handler);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(BEACON_LINK);
  });

  it("drop a sign-in link that comes while the wallet is locked", () => {
    const { bridge, send } = mainProcess();
    listenToDeeplinks(bridge);

    send("maroni:///auth/?code=1");
    send("umami://auth/?code=2");
    const handler = vi.fn();
    handleDeeplinksWith(handler);

    expect(handler).not.toHaveBeenCalled();
  });

  it("go straight to the handler while the app shows, sign-in links included, and are held again after", () => {
    const { bridge, send } = mainProcess();
    listenToDeeplinks(bridge);
    const handler = vi.fn();
    const stop = handleDeeplinksWith(handler);

    send("maroni://auth/?code=1");
    send(BEACON_LINK);
    stop();
    send("maroni://?type=tzip10&data=later");

    expect(handler.mock.calls).toEqual([["maroni://auth/?code=1"], [BEACON_LINK]]);
    const next = vi.fn();
    handleDeeplinksWith(next);
    expect(next).toHaveBeenCalledWith("maroni://?type=tzip10&data=later");
  });

  it("are listened to once per page, however often the start runs", () => {
    const { bridge } = mainProcess();

    listenToDeeplinks(bridge);
    listenToDeeplinks(bridge);
    listenToDeeplinks(undefined);

    expect(bridge.onDeeplink).toHaveBeenCalledTimes(1);
  });
});

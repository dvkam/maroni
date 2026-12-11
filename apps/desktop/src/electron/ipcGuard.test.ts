import { createRequire } from "node:module";

import type * as IpcGuardModule from "../../public/ipcGuard.js";

// ipcGuard.js is a CommonJS file shipped next to electron.js, so it is loaded through Node's own
// require, exactly as the Electron main process does.
const { createIpcGuard, isTrustedSender } = createRequire(import.meta.url)(
  "../../public/ipcGuard.js"
) as typeof IpcGuardModule;

type Frame = {
  parent: Frame | null;
  processId: number;
  routingId: number;
  origin: string;
  detached: boolean;
  isDestroyed: () => boolean;
};

const frame = (overrides: Partial<Frame> = {}): Frame => ({
  parent: null,
  processId: 4,
  routingId: 1,
  origin: "app://assets",
  detached: false,
  isDestroyed: () => false,
  ...overrides,
});

const contents = (mainFrame: Frame = frame()) => ({ mainFrame, isDestroyed: () => false });

const appOrigin = "app://assets";

describe("isTrustedSender", () => {
  const mainWebContents = contents();
  const trusted = (event: unknown) => isTrustedSender(event, { mainWebContents, appOrigin });

  it("accepts the app's main frame in the main window", () => {
    expect(trusted({ sender: mainWebContents, senderFrame: frame() })).toBe(true);
  });

  it("accepts another WebFrameMain object for the same main frame", () => {
    // Electron may hand out distinct objects for one frame; process and routing ids identify it.
    expect(trusted({ sender: mainWebContents, senderFrame: { ...frame() } })).toBe(true);
  });

  it("accepts the dev server's main frame in a development build", () => {
    const devContents = contents(frame({ origin: "http://localhost:3000" }));
    expect(
      isTrustedSender(
        { sender: devContents, senderFrame: frame({ origin: "http://localhost:3000" }) },
        { mainWebContents: devContents, appOrigin: "http://localhost:3000" }
      )
    ).toBe(true);
  });

  it("refuses a subframe, even one of the app's origin", () => {
    const subframe = frame({ parent: mainWebContents.mainFrame, routingId: 7 });
    expect(trusted({ sender: mainWebContents, senderFrame: subframe })).toBe(false);
  });

  it("refuses a frame without a parent that is not the window's main frame", () => {
    // e.g. the root of a fenced frame
    expect(trusted({ sender: mainWebContents, senderFrame: frame({ routingId: 9 }) })).toBe(false);
    expect(trusted({ sender: mainWebContents, senderFrame: frame({ processId: 5 }) })).toBe(false);
  });

  it.each([
    "https://evil.example",
    "app://other-host",
    "app://assets.evil.example",
    "http://localhost:3000",
    "file://",
    "null",
    "",
  ])("refuses the main frame when its origin is %j", origin => {
    expect(trusted({ sender: mainWebContents, senderFrame: frame({ origin }) })).toBe(false);
  });

  it("refuses a missing frame", () => {
    expect(trusted({ sender: mainWebContents, senderFrame: null })).toBe(false);
    expect(trusted({ sender: mainWebContents })).toBe(false);
  });

  it("refuses a destroyed or detached frame", () => {
    expect(
      trusted({ sender: mainWebContents, senderFrame: frame({ isDestroyed: () => true }) })
    ).toBe(false);
    expect(trusted({ sender: mainWebContents, senderFrame: frame({ detached: true }) })).toBe(
      false
    );
  });

  it("refuses a frame whose properties throw", () => {
    const disposed = {
      isDestroyed: () => false,
      get parent(): never {
        throw new Error("Render frame was disposed before WebFrameMain could be accessed");
      },
    };
    expect(trusted({ sender: mainWebContents, senderFrame: disposed })).toBe(false);
  });

  it("refuses another window", () => {
    const otherContents = contents();
    expect(trusted({ sender: otherContents, senderFrame: otherContents.mainFrame })).toBe(false);
  });

  it("refuses everything when there is no main window or it is destroyed", () => {
    const event = { sender: mainWebContents, senderFrame: frame() };
    expect(isTrustedSender(event, { mainWebContents: null, appOrigin })).toBe(false);
    expect(
      isTrustedSender(event, {
        mainWebContents: { ...mainWebContents, isDestroyed: () => true },
        appOrigin,
      })
    ).toBe(false);
  });

  it("refuses a malformed event", () => {
    expect(trusted(undefined)).toBe(false);
    expect(trusted({})).toBe(false);
  });
});

describe("createIpcGuard", () => {
  const setup = (
    trusted: boolean | (() => boolean),
    onRefused: (channel: string) => void = vi.fn()
  ) => {
    const ipcMain = { handle: vi.fn(), on: vi.fn() };
    const guard = createIpcGuard({
      ipcMain,
      isTrustedSender: typeof trusted === "function" ? trusted : () => trusted,
      onRefused,
    });
    const handler = vi.fn((_event: unknown, value: unknown) => `handled ${String(value)}`);
    // The listener the guard registered on ipcMain, as Electron would call it.
    const registered = (method: "handle" | "on") => {
      const listener = ipcMain[method].mock.calls[0]?.[1] as
        | ((event: unknown, ...args: unknown[]) => unknown)
        | undefined;
      if (!listener) {
        throw new Error(`Nothing was registered with ipcMain.${method}`);
      }
      return listener;
    };
    return { ipcMain, guard, handler, registered };
  };

  it("registers handle under the same channel and passes a trusted call through", async () => {
    const { ipcMain, guard, handler, registered } = setup(true);
    guard.handle("channel", handler);

    expect(ipcMain.handle).toHaveBeenCalledWith("channel", expect.any(Function));
    const event = { sender: "main" };
    await expect(registered("handle")(event, 1)).resolves.toBe("handled 1");
    expect(handler).toHaveBeenCalledWith(event, 1);
  });

  it("rejects a refused handle without running its handler or saying why", async () => {
    const { guard, handler, registered } = setup(false);
    guard.handle("channel", handler);

    await expect(registered("handle")({}, 1)).rejects.toThrow(new Error("Request refused"));
    expect(handler).not.toHaveBeenCalled();
  });

  it("treats a sender check that throws as a refusal", async () => {
    const { guard, handler, registered } = setup(() => {
      throw new Error("frame disposed");
    });
    guard.handle("channel", handler);
    guard.on("other", handler);

    await expect(registered("handle")({}, 1)).rejects.toThrow("Request refused");
    registered("on")({}, 1);
    expect(handler).not.toHaveBeenCalled();
  });

  it("accepts only a sender check that returns true", async () => {
    const { guard, handler, registered } = setup(() => "yes" as unknown as boolean);
    guard.handle("channel", handler);

    await expect(registered("handle")({}, 1)).rejects.toThrow("Request refused");
    expect(handler).not.toHaveBeenCalled();
  });

  it("passes a trusted on message through", () => {
    const { ipcMain, guard, handler, registered } = setup(true);
    guard.on("channel", handler);

    expect(ipcMain.on).toHaveBeenCalledWith("channel", expect.any(Function));
    const event = { sender: "main" };
    registered("on")(event, "text");
    expect(handler).toHaveBeenCalledWith(event, "text");
  });

  it("drops a refused on message without running its handler", () => {
    const { guard, handler, registered } = setup(false);
    guard.on("channel", handler);

    expect(registered("on")({}, "text")).toBeUndefined();
    expect(handler).not.toHaveBeenCalled();
  });

  it("reports the channel of every refused message, and of no trusted one", async () => {
    const onRefused = vi.fn();
    let trusted = false;
    const { guard, handler, registered } = setup(() => trusted, onRefused);
    guard.handle("invoked", handler);
    guard.on("sent", handler);

    await expect(registered("handle")({}, 1)).rejects.toThrow("Request refused");
    registered("on")({}, 1);
    expect(onRefused.mock.calls).toEqual([["invoked"], ["sent"]]);

    trusted = true;
    await registered("handle")({}, 1);
    registered("on")({}, 1);
    expect(onRefused).toHaveBeenCalledTimes(2);
  });

  it("refuses the message even when reporting the refusal throws", async () => {
    const { guard, handler, registered } = setup(false, () => {
      throw new Error("log unavailable");
    });
    guard.handle("channel", handler);
    guard.on("other", handler);

    await expect(registered("handle")({}, 1)).rejects.toThrow(new Error("Request refused"));
    expect(registered("on")({}, 1)).toBeUndefined();
    expect(handler).not.toHaveBeenCalled();
  });

  it("works without a refusal callback", async () => {
    const ipcMain = { handle: vi.fn(), on: vi.fn() };
    const guard = createIpcGuard({ ipcMain, isTrustedSender: () => false });
    guard.handle("channel", vi.fn());
    const listener = ipcMain.handle.mock.calls[0]?.[1] as (event: unknown) => Promise<unknown>;

    await expect(listener({})).rejects.toThrow("Request refused");
  });
});

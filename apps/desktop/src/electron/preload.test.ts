import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

// preload.js itself, run against a mocked electron module: what the page gets through the
// context bridge.
const source = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../public/preload.js"),
  "utf8"
);

type Exposed = (...args: unknown[]) => unknown;
type ElectronAPI = {
  onDeeplink: Exposed;
  onLockRequested: Exposed;
  onAppUpdateDownloaded: Exposed;
  onAppUpdateAnnounced: Exposed;
  installAppUpdateAndQuit: Exposed;
  clipboardWriteText: Exposed;
  clipboardClear: Exposed;
  wipeLocalData: Exposed;
  saveReportAsPdf: Exposed;
};

const loadPreload = () => {
  const exposed = new Map<string, unknown>();
  const ipcRenderer = Object.assign(new EventEmitter(), {
    send: vi.fn(),
    invoke: vi.fn((..._args: unknown[]): Promise<unknown> => Promise.resolve(undefined)),
  });
  runInNewContext(source, {
    process: { once: vi.fn(), versions: {} },
    require: (name: string) => {
      if (name !== "electron") {
        throw new Error(`Unexpected module ${name}`);
      }
      return {
        contextBridge: {
          exposeInMainWorld: (key: string, api: unknown) => exposed.set(key, api),
        },
        ipcRenderer,
      };
    },
  });
  return { api: exposed.get("electronAPI") as ElectronAPI, ipcRenderer };
};

// What Electron hands an ipcRenderer listener first; its `sender` is ipcRenderer itself.
const ipcEvent = (ipcRenderer: unknown) => ({ sender: ipcRenderer, ports: [] });

describe("preload electronAPI", () => {
  it("gives the deep-link callback exactly the URL and returns nothing", () => {
    const { api, ipcRenderer } = loadPreload();
    const callback = vi.fn();

    expect(api.onDeeplink(callback)).toBeUndefined();
    ipcRenderer.emit("deeplinkURL", ipcEvent(ipcRenderer), "maroni://?type=tzip10&data=abc");

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback.mock.calls[0]).toEqual(["maroni://?type=tzip10&data=abc"]);
  });

  it("calls the lock callback without arguments, whatever the message holds, and returns nothing", () => {
    const { api, ipcRenderer } = loadPreload();
    const callback = vi.fn();

    expect(api.onLockRequested(callback)).toBeUndefined();
    ipcRenderer.emit("lock-requested", ipcEvent(ipcRenderer));
    ipcRenderer.emit("lock-requested", ipcEvent(ipcRenderer), "unexpected");

    expect(callback.mock.calls).toEqual([[], []]);
    expect(ipcRenderer.send).not.toHaveBeenCalled();
  });

  it("calls the downloaded-update callback without arguments and asks for a repeat", () => {
    const { api, ipcRenderer } = loadPreload();
    const callback = vi.fn();

    expect(api.onAppUpdateDownloaded(callback)).toBeUndefined();
    expect(ipcRenderer.send).toHaveBeenCalledWith("app-update-listener-ready");
    ipcRenderer.emit("app-update-downloaded", ipcEvent(ipcRenderer));

    expect(callback.mock.calls).toEqual([[]]);
  });

  it("gives the announced-update callback only the update", () => {
    const { api, ipcRenderer } = loadPreload();
    const callback = vi.fn();
    const update = { version: "2.0.0", releasePage: "https://github.com/o/r/releases/tag/v2.0.0" };

    expect(api.onAppUpdateAnnounced(callback)).toBeUndefined();
    ipcRenderer.emit("app-update-announced", ipcEvent(ipcRenderer), update);

    expect(callback.mock.calls).toEqual([[update]]);
  });

  it("returns nothing from clipboardClear", () => {
    const { api, ipcRenderer } = loadPreload();

    expect(api.clipboardClear()).toBeUndefined();
    expect(ipcRenderer.send).toHaveBeenCalledWith("clipboard-clear");
  });

  it.each<[keyof ElectronAPI, string, string[]]>([
    ["clipboardWriteText", "clipboard-write", ["text"]],
    ["installAppUpdateAndQuit", "install-app-update", []],
  ])("%s invokes %s and resolves to nothing", async (name, channel, args) => {
    const { api, ipcRenderer } = loadPreload();
    ipcRenderer.invoke.mockResolvedValue(ipcRenderer);

    await expect(api[name](...args)).resolves.toBeUndefined();
    expect(ipcRenderer.invoke).toHaveBeenCalledWith(channel, ...args);
  });

  it.each<keyof ElectronAPI>(["clipboardWriteText", "installAppUpdateAndQuit"])(
    "%s rejects when the main process refuses or fails",
    async name => {
      const { api, ipcRenderer } = loadPreload();
      ipcRenderer.invoke.mockRejectedValue(new Error("Request refused"));

      await expect(api[name]("text")).rejects.toThrow("Request refused");
    }
  );

  it("sends only the suggested name to save a report and returns the main process's answer", async () => {
    const { api, ipcRenderer } = loadPreload();
    ipcRenderer.invoke.mockResolvedValue({ status: "saved", filename: "statement.pdf" });

    await expect(api.saveReportAsPdf("statement.pdf")).resolves.toEqual({
      status: "saved",
      filename: "statement.pdf",
    });
    expect(ipcRenderer.invoke.mock.calls).toEqual([["save-report-pdf", "statement.pdf"]]);

    ipcRenderer.invoke.mockRejectedValue(new Error("Request refused"));
    await expect(api.saveReportAsPdf("statement.pdf")).rejects.toThrow("Request refused");
  });

  it("asks the main process to wipe its data with nothing from the page, and returns its answer", async () => {
    const { api, ipcRenderer } = loadPreload();
    ipcRenderer.invoke.mockResolvedValue({ status: "incomplete" });

    await expect(api.wipeLocalData("ignored")).resolves.toEqual({ status: "incomplete" });
    expect(ipcRenderer.invoke.mock.calls).toEqual([["wipe-local-data"]]);

    ipcRenderer.invoke.mockRejectedValue(new Error("Request refused"));
    await expect(api.wipeLocalData()).rejects.toThrow("Request refused");
  });

  it("never hands ipcRenderer to the page", () => {
    const { api, ipcRenderer } = loadPreload();
    const results = [
      api.onDeeplink(vi.fn()),
      api.onLockRequested(vi.fn()),
      api.onAppUpdateDownloaded(vi.fn()),
      api.onAppUpdateAnnounced(vi.fn()),
      api.clipboardClear(),
    ];

    expect(results).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(Object.values(api)).not.toContain(ipcRenderer);
  });
});

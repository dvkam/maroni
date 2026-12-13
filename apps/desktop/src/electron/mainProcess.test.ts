import { Buffer } from "node:buffer";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { URL as NodeURL, fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

// electron.js itself, run against mocked Electron modules (as scripts/check-repository.mjs does), so
// that these tests exercise the handlers the app really registers.
const publicDir = `${resolve(dirname(fileURLToPath(import.meta.url)), "../../public")}/`;
const nodeRequire = createRequire(import.meta.url);

type Listener = (event: unknown, ...args: unknown[]) => unknown;
type PermissionCheckHandler = (
  webContents: unknown,
  permission: string,
  requestingOrigin: string,
  details: unknown
) => boolean;
type PermissionRequestHandler = (
  webContents: unknown,
  permission: string,
  callback: (granted: boolean) => void,
  details: { requestingUrl?: string | undefined; isMainFrame: boolean }
) => void;
type DevicePermissionHandler = (details: { deviceType: string; origin: string }) => boolean;

const startMainProcess = async ({ failRemovalWith }: { failRemovalWith?: string } = {}) => {
  const handlers = new Map<string, Listener>();
  const session = {
    checkHandler: undefined as PermissionCheckHandler | undefined,
    requestHandler: undefined as PermissionRequestHandler | undefined,
    deviceHandler: undefined as DevicePermissionHandler | undefined,
  };
  const mainFrame = {
    parent: null,
    processId: 3,
    routingId: 1,
    origin: "app://assets",
    detached: false,
    isDestroyed: () => false,
  };
  const contentsEvents = new EventEmitter();
  const webContents = {
    mainFrame,
    isDestroyed: () => false,
    send: vi.fn(),
    printToPDF: vi.fn((_options: unknown) => Promise.resolve(Buffer.from("%PDF-1.7 report"))),
    setWindowOpenHandler: vi.fn(),
    // Its events, such as a reload's did-navigate, are emitted by the tests.
    on: (event: string, listener: (...args: unknown[]) => void) => {
      contentsEvents.on(event, listener);
    },
    session: {
      clearStorageData: vi.fn(() => Promise.resolve()),
      clearCache: vi.fn(() => Promise.resolve()),
      webRequest: { onHeadersReceived: vi.fn(), onBeforeRequest: vi.fn() },
      setDevicePermissionHandler: (handler: DevicePermissionHandler) => {
        session.deviceHandler = handler;
      },
      setPermissionCheckHandler: (handler: PermissionCheckHandler) => {
        session.checkHandler = handler;
      },
      setPermissionRequestHandler: (handler: PermissionRequestHandler) => {
        session.requestHandler = handler;
      },
    },
  };
  const loadedUrls: string[] = [];
  const windows: unknown[] = [];
  const app = Object.assign(new EventEmitter(), {
    isPackaged: true,
    getPath: (name: string) => `/home/user/${name}`,
    getLocaleCountryCode: vi.fn(() => "DE"),
    getVersion: () => "1.0.0",
    isDefaultProtocolClient: () => true,
    requestSingleInstanceLock: () => true,
    setAppUserModelId: vi.fn(),
    whenReady: () => Promise.resolve(),
  });
  const autoUpdater = Object.assign(new EventEmitter(), {
    checkForUpdates: vi.fn(),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
  });
  const clipboard = { writeText: vi.fn(), clear: vi.fn() };
  const powerMonitor = new EventEmitter();
  // The person picks a file in the save dialog unless a test says otherwise.
  const dialog = {
    showSaveDialog: vi.fn((_window: unknown, _options: unknown) =>
      Promise.resolve({ canceled: false, filePath: "/home/user/Documents/statement 2026.pdf" })
    ),
  };
  const writeFile = vi.fn((_file: string, _data: unknown) => Promise.resolve());
  // Removes nothing; records what was removed and how many windows existed then. With
  // failRemovalWith, it throws as Node does, the path in the message.
  const removed: { target: string; options: unknown; windowsBefore: number }[] = [];
  const rmSync = vi.fn((target: string, options: unknown) => {
    if (failRemovalWith !== undefined) {
      throw Object.assign(new Error(`${failRemovalWith}: operation failed, rm '${target}'`), {
        code: failRemovalWith,
      });
    }
    removed.push({ target, options, windowsBefore: windows.length });
  });
  const rm = vi.fn(async (target: string, options: unknown) => {
    rmSync(target, options);
    return Promise.resolve();
  });
  const warn = vi.fn();
  const logError = vi.fn();
  const noop = () => {};
  const modules: Record<string, unknown> = {
    electron: {
      app,
      BrowserWindow: class {
        webContents = webContents;
        loadURL = (url: string) => loadedUrls.push(url);
        on = noop;
        once = noop;
        static getAllWindows = () => [];
        constructor() {
          windows.push(this);
        }
      },
      clipboard,
      dialog,
      ipcMain: {
        handle: (channel: string, listener: Listener) => handlers.set(channel, listener),
        on: (channel: string, listener: Listener) => handlers.set(channel, listener),
      },
      powerMonitor,
      protocol: { handle: noop, registerSchemesAsPrivileged: noop },
    },
    "electron-updater": { autoUpdater },
    "electron-log": { transports: { file: {} }, error: logError, info: noop, warn },
    child_process: { execFile: noop },
    fs: { existsSync: () => false, rmSync, promises: { rm, writeFile } },
    path: nodeRequire("node:path"),
    process: nodeRequire("node:process"),
    url: nodeRequire("node:url"),
  };

  runInNewContext(readFileSync(`${publicDir}electron.js`, "utf8"), {
    __dirname: publicDir,
    URL: NodeURL,
    require: (name: string) =>
      name.startsWith("./") ? nodeRequire(`${publicDir}${name.slice(2)}.js`) : modules[name],
  });
  // The window, with its session handlers, is created once the app is ready.
  await vi.waitFor(() => expect(loadedUrls).toHaveLength(1));

  const call = (channel: string, event: unknown, ...args: unknown[]) => {
    const listener = handlers.get(channel);
    if (!listener) {
      throw new Error(`No handler for ${channel}`);
    }
    return listener(event, ...args);
  };
  const trustedEvent = { sender: webContents, senderFrame: mainFrame };
  const subframeEvent = {
    sender: webContents,
    senderFrame: { ...mainFrame, parent: mainFrame, routingId: 2 },
  };

  return {
    app,
    autoUpdater,
    call,
    clipboard,
    contentsEvents,
    dialog,
    handlers,
    loadedUrls,
    logError,
    powerMonitor,
    removed,
    rmSync,
    session,
    subframeEvent,
    trustedEvent,
    warn,
    webContents,
    windows,
    writeFile,
  };
};

it("loads the packaged app from the origin its checks expect", async () => {
  const { loadedUrls } = await startMainProcess();

  // The frame and permission tests below use this origin, app://assets.
  expect(loadedUrls).toEqual(["app://assets/index.html"]);
});

describe("electron.js start", () => {
  it("removes the leftover copies of the page's storage before it creates the window", async () => {
    const { removed, webContents } = await startMainProcess();

    expect(removed).toEqual(
      [
        "/home/user/userData/Local Storage/leveldb_backup",
        "/home/user/userData/Local Storage/backup_leveldb.json",
      ].map(target => ({
        target,
        // One try each: a held file never holds up the window.
        options: { recursive: true, force: true, maxRetries: 0 },
        windowsBefore: 0,
      }))
    );
    // The page's storage itself is left alone.
    expect(webContents.session.clearStorageData).not.toHaveBeenCalled();
  });

  it("creates the window when the copies cannot be removed, and logs that without a path", async () => {
    const { loadedUrls, warn } = await startMainProcess({ failRemovalWith: "EPERM" });

    expect(loadedUrls).toEqual(["app://assets/index.html"]);
    expect(warn.mock.calls).toEqual([
      ["Start: could not remove Local Storage/leveldb_backup (EPERM)"],
      ["Start: could not remove Local Storage/backup_leveldb.json (EPERM)"],
    ]);
  });
});

describe("electron.js lock requests", () => {
  it.each(["suspend", "lock-screen", "resume", "unlock-screen"])(
    "asks the page to lock on %s, with nothing in the message",
    async event => {
      const { powerMonitor, webContents } = await startMainProcess();
      expect(webContents.send).not.toHaveBeenCalledWith("lock-requested");

      powerMonitor.emit(event);

      expect(webContents.send.mock.calls).toEqual([["lock-requested"]]);
    }
  );

  it("sends nothing for other power events, or to a window that is gone", async () => {
    const { powerMonitor, webContents } = await startMainProcess();

    powerMonitor.emit("on-battery");
    webContents.isDestroyed = () => true;
    powerMonitor.emit("suspend");

    expect(webContents.send).not.toHaveBeenCalled();
  });
});

describe("electron.js IPC channels", () => {
  it("registers the channels the preload script uses", async () => {
    const { handlers } = await startMainProcess();

    expect([...handlers.keys()].sort()).toEqual([
      "app-update-listener-ready",
      "clipboard-clear",
      "clipboard-write",
      "install-app-update",
      "save-report-pdf",
      "wipe-local-data",
    ]);
  });

  describe("wipe-local-data", () => {
    const userData = "/home/user/userData";

    it("clears the session's storage and cache, then removes the leftover copies and the logs", async () => {
      const { call, removed, trustedEvent, warn, webContents } = await startMainProcess();
      removed.length = 0;

      await expect(call("wipe-local-data", trustedEvent)).resolves.toEqual({ status: "wiped" });

      const { clearStorageData, clearCache } = webContents.session;
      // No options: every storage type of every origin.
      expect(clearStorageData.mock.calls).toEqual([[]]);
      expect(clearCache).toHaveBeenCalledTimes(1);
      expect(removed.map(({ target, options }) => [target, options])).toEqual(
        [
          `${userData}/Local Storage/leveldb_backup`,
          `${userData}/Local Storage/backup_leveldb.json`,
          `${userData}/maroni-desktop.log`,
          `${userData}/maroni-desktop.old.log`,
        ].map(target => [
          target,
          // Two retries for a file held for a moment.
          { recursive: true, force: true, maxRetries: 2, retryDelay: 150 },
        ])
      );
      expect(warn).not.toHaveBeenCalled();
    });

    it("answers incomplete when anything may remain, and logs what without a path", async () => {
      const { call, trustedEvent, warn, webContents } = await startMainProcess();
      webContents.session.clearStorageData.mockRejectedValue(new Error("storage failed"));

      await expect(call("wipe-local-data", trustedEvent)).resolves.toEqual({
        status: "incomplete",
      });
      expect(webContents.session.clearCache).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls).toEqual([["Off-boarding: could not remove session storage (Error)"]]);
    });

    it("answers incomplete when a file cannot be removed", async () => {
      const { call, trustedEvent, warn } = await startMainProcess({ failRemovalWith: "EBUSY" });
      warn.mockClear();

      await expect(call("wipe-local-data", trustedEvent)).resolves.toEqual({
        status: "incomplete",
      });
      expect(warn.mock.calls).toEqual([
        ["Off-boarding: could not remove Local Storage/leveldb_backup (EBUSY)"],
        ["Off-boarding: could not remove Local Storage/backup_leveldb.json (EBUSY)"],
        ["Off-boarding: could not remove maroni-desktop.log (EBUSY)"],
        ["Off-boarding: could not remove maroni-desktop.old.log (EBUSY)"],
      ]);
    });

    it("refuses a subframe without clearing or removing anything", async () => {
      const { call, removed, subframeEvent, warn, webContents } = await startMainProcess();
      removed.length = 0;

      await expect(call("wipe-local-data", subframeEvent)).rejects.toThrow("Request refused");
      expect(webContents.session.clearStorageData).not.toHaveBeenCalled();
      expect(webContents.session.clearCache).not.toHaveBeenCalled();
      expect(removed).toEqual([]);
      expect(warn.mock.calls).toEqual([
        ["Refused an IPC message on wipe-local-data from an untrusted sender"],
      ]);
    });
  });

  describe("save-report-pdf", () => {
    const SUGGESTED = "maroni-activity-tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h-mainnet-report.pdf";

    it("prints the sender's page to a PDF without backgrounds and writes the file the person picked", async () => {
      const { call, dialog, trustedEvent, webContents, windows, writeFile } =
        await startMainProcess();

      await expect(call("save-report-pdf", trustedEvent, SUGGESTED)).resolves.toEqual({
        status: "saved",
        filename: "statement 2026.pdf",
      });

      expect(dialog.showSaveDialog).toHaveBeenCalledTimes(1);
      const [parent, options] = dialog.showSaveDialog.mock.calls[0] ?? [];
      expect(parent).toBe(windows[0]);
      expect(options).toEqual({
        title: "Save report as PDF",
        defaultPath: `/home/user/downloads/${SUGGESTED}`,
        filters: [{ name: "PDF", extensions: ["pdf"] }],
        properties: ["createDirectory", "showOverwriteConfirmation"],
      });
      expect(webContents.printToPDF).toHaveBeenCalledTimes(1);
      expect(webContents.printToPDF.mock.calls[0]?.[0]).toMatchObject({
        printBackground: false,
        pageSize: "A4",
      });
      expect(writeFile.mock.calls).toEqual([
        ["/home/user/Documents/statement 2026.pdf", Buffer.from("%PDF-1.7 report")],
      ]);
    });

    it("prints on Letter paper where that is the usual size", async () => {
      const { app, call, trustedEvent, webContents } = await startMainProcess();
      app.getLocaleCountryCode.mockReturnValue("US");

      await call("save-report-pdf", trustedEvent, SUGGESTED);

      expect(webContents.printToPDF.mock.calls[0]?.[0]).toMatchObject({ pageSize: "Letter" });
    });

    it.each([
      ["../../.ssh/authorized_keys", "authorized_keys.pdf"],
      ["C:\\Windows\\System32\\drivers\\etc\\hosts", "hosts.pdf"],
      ["report.pdf.exe", "report.pdf.exe.pdf"],
      ['<img src=x onerror="alert(1)">.pdf', "img src=x onerror=alert(1).pdf"],
      ["statement\u202Efdp.exe", "statementfdp.exe.pdf"],
      ["...", "maroni-activity-report.pdf"],
      ["CON.pdf", "maroni-activity-report.pdf"],
      [{ toString: (): string => "/etc/passwd" }, "maroni-activity-report.pdf"],
      [undefined, "maroni-activity-report.pdf"],
    ])("suggests only a file name in Downloads for %j", async (suggested, name) => {
      const { call, dialog, trustedEvent } = await startMainProcess();

      await call("save-report-pdf", trustedEvent, suggested);

      expect(dialog.showSaveDialog.mock.calls[0]?.[1]).toMatchObject({
        defaultPath: `/home/user/downloads/${name}`,
      });
    });

    it("prints and writes nothing when the person cancels the save dialog", async () => {
      const { call, dialog, trustedEvent, webContents, writeFile } = await startMainProcess();
      dialog.showSaveDialog.mockResolvedValue({ canceled: true, filePath: "" });

      await expect(call("save-report-pdf", trustedEvent, SUGGESTED)).resolves.toEqual({
        status: "cancelled",
      });
      expect(webContents.printToPDF).not.toHaveBeenCalled();
      expect(writeFile).not.toHaveBeenCalled();
    });

    it("reports a failure to print and writes nothing", async () => {
      const { call, logError, trustedEvent, webContents, writeFile } = await startMainProcess();
      const failure = new Error("Printing failed");
      webContents.printToPDF.mockRejectedValue(failure);

      await expect(call("save-report-pdf", trustedEvent, SUGGESTED)).resolves.toEqual({
        status: "failed",
      });
      expect(writeFile).not.toHaveBeenCalled();
      expect(logError).toHaveBeenCalledWith("Failed to save the report as a PDF", failure);
    });

    it("prints and writes nothing when the page reloaded while the dialog was open", async () => {
      const { call, contentsEvents, dialog, trustedEvent, warn, webContents, writeFile } =
        await startMainProcess();
      // A change of the hash route before the dialog is the same page.
      contentsEvents.emit("did-navigate-in-page");
      dialog.showSaveDialog.mockImplementation(() => {
        // The page locks, which reloads it, while the person picks a file.
        contentsEvents.emit("did-navigate");
        return Promise.resolve({ canceled: false, filePath: "/home/user/Documents/report.pdf" });
      });

      await expect(call("save-report-pdf", trustedEvent, SUGGESTED)).resolves.toEqual({
        status: "failed",
      });
      expect(webContents.printToPDF).not.toHaveBeenCalled();
      expect(writeFile).not.toHaveBeenCalled();
      expect(warn.mock.calls).toEqual([
        ["Did not save the report: the page reloaded while the save dialog was open"],
      ]);
    });

    it("writes nothing when the page reloaded while it was printed", async () => {
      const { call, contentsEvents, trustedEvent, webContents, writeFile } =
        await startMainProcess();
      webContents.printToPDF.mockImplementation(() => {
        contentsEvents.emit("did-navigate");
        return Promise.resolve(Buffer.from("%PDF-1.7 lock screen"));
      });

      await expect(call("save-report-pdf", trustedEvent, SUGGESTED)).resolves.toEqual({
        status: "failed",
      });
      expect(writeFile).not.toHaveBeenCalled();
    });

    it("saves a report asked for after an earlier reload", async () => {
      const { call, contentsEvents, trustedEvent, writeFile } = await startMainProcess();
      contentsEvents.emit("did-navigate");

      await expect(call("save-report-pdf", trustedEvent, SUGGESTED)).resolves.toMatchObject({
        status: "saved",
      });
      expect(writeFile).toHaveBeenCalledTimes(1);
    });

    it("reports a failure to write the file", async () => {
      const { call, trustedEvent, writeFile } = await startMainProcess();
      writeFile.mockRejectedValue(new Error("EACCES: permission denied"));

      await expect(call("save-report-pdf", trustedEvent, SUGGESTED)).resolves.toEqual({
        status: "failed",
      });
    });

    it("refuses a subframe without opening a dialog or printing", async () => {
      const { call, dialog, subframeEvent, warn, webContents, writeFile } =
        await startMainProcess();

      await expect(call("save-report-pdf", subframeEvent, SUGGESTED)).rejects.toThrow(
        "Request refused"
      );
      expect(dialog.showSaveDialog).not.toHaveBeenCalled();
      expect(webContents.printToPDF).not.toHaveBeenCalled();
      expect(writeFile).not.toHaveBeenCalled();
      expect(warn.mock.calls).toEqual([
        ["Refused an IPC message on save-report-pdf from an untrusted sender"],
      ]);
    });
  });

  describe("clipboard-write", () => {
    it("writes a string from the app's main frame", async () => {
      const { call, clipboard, trustedEvent } = await startMainProcess();

      await expect(call("clipboard-write", trustedEvent, "seed words")).resolves.toBeUndefined();
      expect(clipboard.writeText).toHaveBeenCalledWith("seed words");
    });

    it.each([[undefined], [42], [{ toString: () => "text" }], [["text"]], [null]])(
      "refuses %j",
      async value => {
        const { call, clipboard, trustedEvent } = await startMainProcess();

        await expect(call("clipboard-write", trustedEvent, value)).rejects.toThrow(
          "Request refused"
        );
        expect(clipboard.writeText).not.toHaveBeenCalled();
      }
    );

    it("refuses a subframe", async () => {
      const { call, clipboard, subframeEvent } = await startMainProcess();

      await expect(call("clipboard-write", subframeEvent, "text")).rejects.toThrow(
        "Request refused"
      );
      expect(clipboard.writeText).not.toHaveBeenCalled();
    });
  });

  it("drops clipboard-clear from a subframe", async () => {
    const { call, clipboard, subframeEvent, trustedEvent } = await startMainProcess();

    call("clipboard-clear", subframeEvent);
    expect(clipboard.clear).not.toHaveBeenCalled();
    call("clipboard-clear", trustedEvent);
    expect(clipboard.clear).toHaveBeenCalledTimes(1);
  });

  it("logs the channel of a refused message, and nothing for the app's main frame", async () => {
    const { call, subframeEvent, trustedEvent, warn } = await startMainProcess();

    call("clipboard-clear", trustedEvent);
    await call("wipe-local-data", trustedEvent);
    expect(warn).not.toHaveBeenCalled();

    call("clipboard-clear", subframeEvent);
    await expect(call("wipe-local-data", subframeEvent)).rejects.toThrow("Request refused");
    expect(warn.mock.calls).toEqual([
      ["Refused an IPC message on clipboard-clear from an untrusted sender"],
      ["Refused an IPC message on wipe-local-data from an untrusted sender"],
    ]);
  });

  it("does not log a refusal of its own arguments as a refused sender", async () => {
    const { call, trustedEvent, warn } = await startMainProcess();

    await expect(call("clipboard-write", trustedEvent, 42)).rejects.toThrow("Request refused");
    await expect(call("install-app-update", trustedEvent)).rejects.toThrow("Request refused");
    expect(warn).not.toHaveBeenCalled();
  });

  describe("install-app-update", () => {
    it("rejects when no update was downloaded", async () => {
      const { autoUpdater, call, trustedEvent } = await startMainProcess();

      await expect(call("install-app-update", trustedEvent)).rejects.toThrow("Request refused");
      expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
    });

    it("installs a downloaded update and resolves when the app quits", async () => {
      const { app, autoUpdater, call, trustedEvent } = await startMainProcess();
      autoUpdater.emit("update-downloaded", { version: "1.1.0" });
      const errorListeners = autoUpdater.listenerCount("error");

      const result = call("install-app-update", trustedEvent);
      expect(autoUpdater.quitAndInstall).toHaveBeenCalledTimes(1);
      app.emit("before-quit");
      await expect(result).resolves.toBeUndefined();
      expect(autoUpdater.listenerCount("error")).toBe(errorListeners);
    });

    it("rejects when electron-updater reports an error", async () => {
      const { app, autoUpdater, call, trustedEvent } = await startMainProcess();
      autoUpdater.emit("update-downloaded", { version: "1.1.0" });

      const result = call("install-app-update", trustedEvent);
      autoUpdater.emit("error", new Error("installer failed"));
      await expect(result).rejects.toThrow("The update could not be installed");
      expect(app.listenerCount("before-quit")).toBe(0);
    });

    it("rejects when quitAndInstall throws", async () => {
      const { autoUpdater, call, trustedEvent } = await startMainProcess();
      autoUpdater.emit("update-downloaded", { version: "1.1.0" });
      autoUpdater.quitAndInstall.mockImplementation(() => {
        throw new Error("boom");
      });

      await expect(call("install-app-update", trustedEvent)).rejects.toThrow(
        "The update could not be installed"
      );
    });

    it("refuses a subframe even with a downloaded update", async () => {
      const { autoUpdater, call, subframeEvent } = await startMainProcess();
      autoUpdater.emit("update-downloaded", { version: "1.1.0" });

      await expect(call("install-app-update", subframeEvent)).rejects.toThrow("Request refused");
      expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
    });
  });
});

describe("electron.js session permissions", () => {
  const request = async (permission: string, requestingUrl: string | undefined) => {
    const { session } = await startMainProcess();
    const callback = vi.fn();
    session.requestHandler?.({}, permission, callback, { requestingUrl, isMainFrame: true });
    expect(callback).toHaveBeenCalledTimes(1);
    return callback.mock.calls[0]?.[0] as boolean;
  };

  it.each(["clipboard-read", "clipboard-sanitized-write"])(
    "grants a %s request from the app's origin, as before",
    async permission => {
      expect(await request(permission, "app://assets/index.html#/home")).toBe(true);
    }
  );

  it.each(["notifications", "geolocation", "media", "openExternal", "unknown"])(
    "denies a %s request from the app's origin, as before",
    async permission => {
      expect(await request(permission, "app://assets/index.html")).toBe(false);
    }
  );

  it.each([
    "https://evil.example/",
    "app://other-host/index.html",
    "http://localhost:3000/",
    "about:blank",
    "",
    undefined,
  ])("denies a clipboard-read request from %j", async requestingUrl => {
    expect(await request("clipboard-read", requestingUrl)).toBe(false);
  });

  it("answers permission checks from the app's origin and denies other origins", async () => {
    const { session } = await startMainProcess();
    const check = (permission: string, origin: string) =>
      session.checkHandler?.(null, permission, origin, { isMainFrame: true });

    for (const permission of [
      "usb",
      "clipboard-sanitized-write",
      "clipboard-read",
      "background-sync",
      "accessibility-events",
    ]) {
      // Electron passes the frame's origin as a URL, with a path of "/".
      expect(check(permission, "app://assets/")).toBe(true);
      expect(check(permission, "app://assets")).toBe(true);
      expect(check(permission, "https://evil.example/")).toBe(false);
      expect(check(permission, "app://other-host/")).toBe(false);
      expect(check(permission, "null")).toBe(false);
      expect(check(permission, "")).toBe(false);
    }
    expect(check("hid", "app://assets/")).toBe(false);
    expect(check("notifications", "app://assets/")).toBe(false);
  });

  it.each(["clipboard-read", "clipboard-sanitized-write"])(
    "answers a %s check as a request for it from the same page is answered",
    async permission => {
      const { session } = await startMainProcess();
      const page = "app://assets/index.html?smoke=1#/home";

      expect(session.checkHandler?.(null, permission, "app://assets/", { isMainFrame: true })).toBe(
        await request(permission, page)
      );
    }
  );

  it("grants USB devices to the app's origin only", async () => {
    const { session } = await startMainProcess();
    const device = (deviceType: string, origin: string) =>
      session.deviceHandler?.({ deviceType, origin });

    expect(device("usb", "app://assets")).toBe(true);
    expect(device("hid", "app://assets")).toBe(false);
    expect(device("usb", "https://evil.example")).toBe(false);
    // The packaged app never loads the dev server.
    expect(device("usb", "http://localhost:3000")).toBe(false);
  });
});

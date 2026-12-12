// Module to control the application lifecycle and the native browser window.
const {
  app,
  BrowserWindow,
  shell,
  net,
  ipcMain,
  protocol,
  clipboard,
  dialog,
} = require("electron");
const { execFile } = require("child_process");
const path = require("path");
const url = require("url");
const process = require("process");
const { autoUpdater } = require("electron-updater");
const { Level } = require("level");
const log = require("electron-log");
const fs = require("fs");

const APP_PROTOCOL = "app";
const APP_HOST = "assets";

// Written out rather than built with url.format, which yields app:///assets/index.html: Chromium
// reads that as host "assets", but Node's URL parser, which the origin checks below use, reads an
// empty host, so no page of the app would match the app's origin.
const appURL = app.isPackaged
  ? `${APP_PROTOCOL}://${APP_HOST}/index.html`
  : "http://localhost:3000";

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
    },
  },
]);

// Configure electron-log
log.transports.file.resolvePathFn = () => path.join(app.getPath("userData"), "maroni-desktop.log");

// Answers getBackupData (registered in start()).
function readBackupData() {
  const backupPath = path.normalize(
    path.join(app.getPath("userData"), "Local Storage", "backup_leveldb.json")
  );

  if (!fs.existsSync(backupPath)) {
    return;
  }

  const backupData = JSON.parse(fs.readFileSync(backupPath, "utf-8"));

  return backupData;
}

async function createBackupFromPrevDB() {
  const dbPath = path.normalize(path.join(app.getPath("userData"), "Local Storage", "leveldb"));
  const backupPath = path.normalize(
    path.join(app.getPath("userData"), "Local Storage", "backup_leveldb.json")
  );
  const dbBackupPath = path.normalize(
    path.join(app.getPath("userData"), "Local Storage", "leveldb_backup")
  );

  if (!fs.existsSync(dbPath)) {
    log.error("LevelDB database not found at path. Code:EM01", dbPath);
    return;
  }

  if (fs.existsSync(backupPath)) {
    log.info("Backup file already exists. Skipping migration.");
    return;
  }

  // Copy the database to not lose original data
  fs.cpSync(dbPath, dbBackupPath, { recursive: true });

  const db = new Level(dbBackupPath);

  // Retry logic for opening the database
  const maxRetries = 3;
  const retryDelay = 1000;

  const tryOpenDb = async retriesLeft => {
    try {
      log.info(`Attempting to open DB. Retries left: ${retriesLeft}`);
      await db.open();
      log.info("DB opened successfully");
      return;
    } catch (error) {
      if (retriesLeft <= 0) {
        log.error("Failed to open DB after all retries", error);
        throw error;
      }

      log.warn(`Failed to open DB. Retrying in ${retryDelay}ms...`, error);
      await new Promise(resolve => setTimeout(resolve, retryDelay));
      return tryOpenDb(retriesLeft - 1);
    }
  };

  try {
    await tryOpenDb(maxRetries);

    const storage = {};

    // Function to clean up the string (removing non-printable chars)
    function cleanString(str) {
      str = str.replace(/[\x00\x01\x17\x10\x0f]/g, "");

      return str;
    }

    const KEYS_TO_MIGRATE = ["_file://\x00\x01persist:accounts", "_file://\x00\x01persist:root"];
    const ROOT_KEYS_TO_MIGRATE = [
      "batches",
      "beacon",
      "networks",
      "contacts",
      "protocolSettings",
      "_persist",
    ];

    const extractKeys = json => {
      // if json is not a string, it's already a valid object
      if (typeof json !== "string") {
        return json;
      }

      const regexp = /"([^"]+)":("[^"\\]*(?:\\.[^"\\]*)*"|{[^}]+})/g;

      const result = {};
      const matches = json.matchAll(regexp);

      for (const [_, key, value] of matches) {
        if (ROOT_KEYS_TO_MIGRATE.includes(key)) {
          try {
            // Try to parse the value if it's a valid JSON
            result[key] = JSON.parse(value);
          } catch {
            // If parsing fails, store as raw string
            result[key] = value.replace(/^"|"$/g, "");
          }
        }
      }

      return result;
    };

    for await (const [_key, value] of db.iterator()) {
      if (KEYS_TO_MIGRATE.includes(_key)) {
        let cleanedValue = cleanString(value);

        const key = _key.includes("_file://\x00\x01persist:root")
          ? "persist:root"
          : "persist:accounts";

        try {
          storage[key] = JSON.parse(cleanedValue);
        } catch (_) {
          // Store as raw value if JSON parsing fails
          storage[key] = cleanedValue;
        }
      }
    }

    if (Object.keys(storage).length === 0) {
      log.info("No data found to migrate. Code:EM02");
      return;
    }

    const preparedStorage = {
      ...storage,
      "persist:root": extractKeys(storage["persist:root"]),
    };

    // Write preparedStorage to JSON file
    try {
      fs.writeFileSync(backupPath, JSON.stringify(preparedStorage, null, 2), "utf-8");
      log.info("Backup successfully created at:", backupPath);
    } catch (err) {
      log.error("Error during LevelDB backup creation. Code:EM2.", err);
    }
  } catch (err) {
    log.error("Error during key migration. Code:EM4.", err);
  } finally {
    db.close().catch(err => {
      log.error("Error closing the database. Code:EM5", err);
    });
  }
}

// Keep a global reference of the window object, if you don't, the window will
// be closed automatically when the JavaScript object is garbage collected.
let mainWindow;
let deeplinkURL;

// Create the native browser window.
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 1024,
    minWidth: 1200,
    minHeight: 900,
    backgroundColor: "#000000",
    show: false,
    icon: path.join(__dirname, "icon.ico"),
    webPreferences: {
      // Set the path of an additional "preload" script that can be used to
      // communicate between node-land and browser-land.
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      sandbox: true,
      webSecurity: true,
      experimentalFeatures: false,
      devTools: false,
    },
  });

  // Auto grant device permission if served in electron container as electron is missing the chrome dialog
  // https://www.electronjs.org/docs/latest/api/session#sessetdevicepermissionhandlerhandler
  mainWindow.webContents.session.setDevicePermissionHandler(details => {
    return details.deviceType === "usb" && hasAppOrigin(details.origin, appOrigin);
  });

  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": ["script-src 'self'"],
      },
    });
  });

  // Only the app's own origin gets any permission; every other origin is denied everything.
  // Electron passes requestingOrigin as a URL (app://assets/ for the packaged app's pages).
  // The clipboard permissions are the ones the request handler below grants, so that the status a
  // page queries matches what a request gets: the app reads the clipboard to paste a seed phrase or
  // a pairing request.
  mainWindow.webContents.session.setPermissionCheckHandler((_, permission, requestingOrigin) => {
    if (!hasAppOrigin(requestingOrigin, appOrigin)) {
      return false;
    }
    switch (permission) {
      case "usb":
      case "clipboard-sanitized-write":
      case "clipboard-read":
      case "background-sync":
      case "accessibility-events":
        return true;
      default:
        return false;
    }
  });

  // details.requestingUrl is the full URL the requesting frame last committed.
  mainWindow.webContents.session.setPermissionRequestHandler((_, permission, callback, details) => {
    if (!hasAppOrigin(details?.requestingUrl, appOrigin)) {
      callback(false);
      return;
    }
    switch (permission) {
      case "clipboard-sanitized-write":
      case "clipboard-read":
        callback(true);
        break;
      default:
        callback(false);
    }
  });

  mainWindow.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    if (details.url.startsWith("http://")) {
      return callback({ cancel: true });
    }
    callback({});
  });

  protocol.handle(APP_PROTOCOL, async req => {
    try {
      const uri = new URL(decodeURI(req.url));
      const pathname = uri.pathname === "/" ? "/index.html" : uri.pathname;
      if (
        req.url.includes("..") || // relative paths aren't allowed
        uri.protocol !== `${APP_PROTOCOL}:` || // protocol mismatch
        !pathname || // path must be defined
        uri.host !== APP_HOST // host must match
      ) {
        return new Response("Invalid request", { status: 400 });
      }

      const pathToServe = path.join(__dirname, pathname);
      const relativePath = path.relative(__dirname, pathToServe);
      if (!(relativePath && !relativePath.startsWith("..") && !path.isAbsolute(relativePath))) {
        return new Response("Invalid request", { status: 400 });
      }
      return net.fetch(url.pathToFileURL(pathToServe).href);
    } catch (e) {
      return new Response("Unexpected error in app:// protocol handler.", { status: 500 });
    }
  });

  mainWindow.loadURL(appURL);

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();

    if (deeplinkURL) {
      mainWindow.webContents.send("deeplinkURL", deeplinkURL);
      deeplinkURL = null;
    } else if (process.platform === "win32" || process.platform === "linux") {
      // Protocol handler for windows & linux
      const argv = process.argv;
      const index = argv.findIndex(isAppLink);
      if (index !== -1) {
        mainWindow.webContents.send("deeplinkURL", argv[index]);
      }
    }
  });

  // Emitted when the window is closed.
  mainWindow.on("closed", () => {
    // Dereference the window object, usually you would store windows
    // in an array if your app supports multi windows, this is the time
    // when you should delete the corresponding element.
    mainWindow = null;
  });
}

const {
  appOriginOf,
  decideWindowOpen,
  hasAppOrigin,
  isNavigationAllowed,
  schemeForLog,
} = require("./navigationPolicy");
const { APP_ID } = require("./appIdentity");
const { IDENTITY } = require("./appIdentity");
const { createIpcGuard, isTrustedSender, refusedError } = require("./ipcGuard");
const { reportPdfFileName, reportPdfOptions } = require("./reportPdf");

const appOrigin = appOriginOf(appURL);

// Every IPC channel is registered through this guard (scripts/check-repository.mjs checks it): a
// handler only sees messages from the app's own page in the main frame of the main window. Each
// refusal is logged with its channel only; the smoke test (apps/desktop-smoke) reads this line.
const ipc = createIpcGuard({
  ipcMain,
  isTrustedSender: event =>
    isTrustedSender(event, { mainWebContents: mainWindow?.webContents ?? null, appOrigin }),
  onRefused: channel => log.warn(`Refused an IPC message on ${channel} from an untrusted sender`),
});

// A link in the command line that the app was registered to open (see the scheme loop in start()).
const isAppLink = arg => IDENTITY.linkSchemes.some(scheme => arg.startsWith(`${scheme}://`));

// Squirrel.Mac only installs an update that satisfies the running app's code signature, which an
// update can only do when the app is signed with a certificate Apple issued (see updatePolicy.js).
function isSignedByAppleCertificate() {
  // The executable is <name>.app/Contents/MacOS/<name>.
  const appBundle = path.resolve(path.dirname(app.getPath("exe")), "..", "..");
  return new Promise(resolve => {
    execFile("/usr/bin/codesign", ["--verify", "-R=anchor apple generic", appBundle], error => {
      if (error) {
        log.info("The app is not signed with a certificate Apple issued", error.message);
      }
      resolve(!error);
    });
  });
}

// Deny by default for every webContents the app creates (see navigationPolicy.js):
// no new Electron windows, no top-level navigation or redirect away from the app's origin, no <webview>.
function applyNavigationPolicy(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    const { action, openExternal } = decideWindowOpen(url);
    if (openExternal) {
      shell.openExternal(openExternal).catch(err => log.error("Failed to open external link", err));
    } else {
      log.warn(`Blocked window.open to a ${schemeForLog(url)} URL`);
    }
    return { action };
  });

  contents.on("will-navigate", event => {
    if (!isNavigationAllowed(event.url, appOrigin)) {
      event.preventDefault();
      log.warn(`Blocked navigation to a ${schemeForLog(event.url)} URL`);
    }
  });

  contents.on("will-redirect", event => {
    if (event.isMainFrame && !isNavigationAllowed(event.url, appOrigin)) {
      event.preventDefault();
      log.warn(`Blocked redirect to a ${schemeForLog(event.url)} URL`);
    }
  });

  contents.on("will-attach-webview", event => {
    event.preventDefault();
    log.warn("Blocked <webview> attachment");
  });
}

function start() {
  if (process.platform === "win32") {
    // The installer gives the app's shortcuts the application id as their AppUserModelID. Without the
    // same id here, Windows treats the running app as a different program from its pinned shortcut.
    app.setAppUserModelId(APP_ID);
  }

  app.on("web-contents-created", (_event, contents) => applyNavigationPolicy(contents));

  app.on("open-url", (_event, url) => {
    if (mainWindow) {
      mainWindow.webContents.send("deeplinkURL", url);
    } else {
      deeplinkURL = url;
    }
  });

  // Assure single instance
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  // Check for app updates. updatePolicy.js decides what happens with a newer version: a build that
  // can verify it downloads it and installs it only when the user clicks "Update Maroni"; a build
  // that cannot only tells the user and links to the release.
  const {
    canVerifyUpdates,
    decideOfferedUpdate,
    initialUpdateState,
    reduceUpdateEvent,
    releasePageUrl,
    updaterSettingsFor,
  } = require("./updatePolicy");
  const updaterSettings = updaterSettingsFor(IDENTITY);
  autoUpdater.logger = log;
  if (updaterSettings.channel !== null) {
    autoUpdater.channel = updaterSettings.channel;
  }
  // Set after channel, whose setter also allows downgrades.
  autoUpdater.allowPrerelease = updaterSettings.allowPrerelease;
  autoUpdater.allowDowngrade = updaterSettings.allowDowngrade;
  autoUpdater.autoDownload = updaterSettings.autoDownload;
  autoUpdater.autoInstallOnAppQuit = updaterSettings.autoInstallOnAppQuit;
  autoUpdater.on("error", () => {
    // Already logged by autoUpdater.logger; listener prevents unhandled EventEmitter error events.
  });
  try {
    Promise.resolve(autoUpdater.checkForUpdates()).catch(() => {
      // Already logged by autoUpdater.logger; prevents unhandled promise rejections.
    });
  } catch (e) {
    log.error(e);
  }

  // The social sign-in redirect page (auth.umamiwallet.com, see packages/social-auth/src/Auth.ts)
  // returns to the app through umami://auth/, so the umami scheme stays until that page is our own.
  // A nightly registers no scheme (see appIdentity.js), so it never takes maroni:// or umami://
  // links away from an installed stable build; social sign-in therefore does not work in it.
  for (const scheme of IDENTITY.linkSchemes) {
    if (!app.isDefaultProtocolClient(scheme)) {
      // Define custom protocol handler. Deep linking works on packaged versions of the application!
      app.setAsDefaultProtocolClient(scheme);
    }
  }

  // Quit when all windows are closed.
  app.on("window-all-closed", () => {
    // On macOS it is common for applications and their menu bar
    // to stay active until the user quits explicitly with Cmd + Q
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("second-instance", (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
      // Protocol handler for win32
      // argv: An array of the second instance's (command line / deep linked) arguments
      if (process.platform === "win32" || process.platform === "linux") {
        // Protocol handler for windows & linux
        const index = argv.findIndex(isAppLink);
        if (index !== -1) {
          mainWindow.webContents.send("deeplinkURL", argv[index]);
        }
      }
    } else {
      createWindow();
    }
  });

  // This method will be called when Electron has finished its initialization and
  // is ready to create the browser windows.
  // Some APIs can only be used after this event occurs.
  app.whenReady().then(async () => {
    // Execute createBackupFromPrevDB at the beginning
    try {
      await createBackupFromPrevDB();
    } catch (error) {
      log.error("Error has occured while migrating the app", error);
    }

    createWindow();
  });

  app.on("activate", function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });

  // Send event to UI when app update is ready to be installed.
  // Nothing is installed until the user triggers it (autoInstallOnAppQuit is false).
  autoUpdater.on("update-downloaded", event => {
    log.info(`Maroni update ${event.version} downloaded and ready to be installed`);
    if (mainWindow) {
      mainWindow.webContents.send("app-update-downloaded");
    }
  });

  // Remember a downloaded or announced update, so that a renderer that starts listening later is still
  // told about it and so that install-app-update only installs what was actually downloaded.
  let updateState = initialUpdateState();
  const applyUpdateEvent = updateEvent => {
    const { state, action } = reduceUpdateEvent(updateState, updateEvent);
    updateState = state;
    return action;
  };
  autoUpdater.on("update-downloaded", event => {
    applyUpdateEvent({ type: "downloaded", version: event.version });
  });
  ipc.on("app-update-listener-ready", ipcEvent => {
    const action = applyUpdateEvent({ type: "renderer-listening" });
    if (action === "notify-renderer") {
      ipcEvent.sender.send("app-update-downloaded");
    } else if (action === "announce-to-renderer") {
      ipcEvent.sender.send("app-update-announced", updateState.announcedUpdate);
    }
  });

  // The feed found a newer version; nothing is downloaded yet (autoDownload is false).
  const handleUpdateAvailable = async info => {
    // app-update.yml as electron-updater reads it: the repository and, for a signed Windows
    // build, the publisher.
    const updateConfig = await autoUpdater.configOnDisk.value;
    const canVerify = canVerifyUpdates({
      platform: process.platform,
      publisherName: updateConfig?.publisherName,
      signedByAppleCertificate:
        process.platform === "darwin" && (await isSignedByAppleCertificate()),
    });
    const decision = decideOfferedUpdate({
      updateChannel: IDENTITY.updateChannel,
      currentVersion: app.getVersion(),
      offeredVersion: info.version,
      canVerify,
    });
    log.info(`Maroni update ${info.version}: ${decision}`);
    if (decision === "download") {
      autoUpdater.downloadUpdate().catch(() => {
        // Already logged by autoUpdater.logger; prevents unhandled promise rejections.
      });
    } else if (decision === "announce") {
      const releasePage = releasePageUrl(updateConfig, info.version);
      if (releasePage === null) {
        log.warn("app-update.yml names no GitHub repository, so the update cannot be announced");
        return;
      }
      const action = applyUpdateEvent({ type: "announced", version: info.version, releasePage });
      if (action === "announce-to-renderer" && mainWindow) {
        mainWindow.webContents.send("app-update-announced", updateState.announcedUpdate);
      }
    }
  };
  autoUpdater.on("update-available", info => {
    handleUpdateAvailable(info).catch(error =>
      log.error("Failed to handle an available update", error)
    );
  });

  // The user clicked "Update Maroni". The renderer tells the user when this rejects: no update was
  // downloaded, or electron-updater reports an error before the app quits to install it.
  ipc.handle("install-app-update", () => {
    if (applyUpdateEvent({ type: "install-requested" }) !== "quit-and-install") {
      throw refusedError();
    }
    return new Promise((resolve, reject) => {
      // electron-updater reports a failed install (also one from Squirrel.Mac, later) only as an
      // "error" event, and its logger has already written it to the log.
      const onError = () => {
        app.off("before-quit", onQuit);
        reject(new Error("The update could not be installed"));
      };
      const onQuit = () => {
        autoUpdater.off("error", onError);
        resolve();
      };
      autoUpdater.once("error", onError);
      app.once("before-quit", onQuit);
      try {
        autoUpdater.quitAndInstall();
      } catch (error) {
        log.error("Failed to install the update", error);
        autoUpdater.off("error", onError);
        onError();
      }
    });
  });

  // Accepts one string, the text the user copies; anything else is refused before it reaches the
  // clipboard.
  ipc.handle("clipboard-write", (_, text) => {
    if (typeof text !== "string") {
      throw refusedError();
    }
    clipboard.writeText(text);
  });

  ipc.on("clipboard-clear", () => {
    clipboard.clear();
  });

  ipc.handle("getBackupData", () => readBackupData());

  // Saves the page of the window as it prints (the export dialog shows only its report then) as a
  // PDF, in the file the person picks in the save dialog. The renderer sends at most a name to
  // suggest; it never names a folder or a path and sends no content. Answers how it ended:
  // { status: "saved", filename } with the name of the file only, or "cancelled" or "failed".
  ipc.handle("save-report-pdf", async (event, suggestedName) => {
    try {
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: "Save report as PDF",
        defaultPath: path.join(app.getPath("downloads"), reportPdfFileName(suggestedName)),
        filters: [{ name: "PDF", extensions: ["pdf"] }],
        properties: ["createDirectory", "showOverwriteConfirmation"],
      });
      if (canceled || !filePath) {
        return { status: "cancelled" };
      }
      const pdf = await event.sender.printToPDF(reportPdfOptions(app.getLocaleCountryCode()));
      await fs.promises.writeFile(filePath, pdf);
      return { status: "saved", filename: path.basename(filePath) };
    } catch (error) {
      log.error("Failed to save the report as a PDF", error);
      return { status: "failed" };
    }
  });
}

start();

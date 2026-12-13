// All of the Node.js APIs are available in the preload process.
// It has the same sandbox as a Chrome extension.
const { contextBridge, ipcRenderer } = require("electron");

// As an example, here we use the exposeInMainWorld API to expose the browsers
// and node versions to the main window.
// They'll be accessible at "window.versions".
process.once("loaded", () => {
  contextBridge.exposeInMainWorld("versions", process.versions);
});

// Every function below hands the page only what it asked for: a listener gets the message's values,
// never the IPC event (whose `sender` is ipcRenderer), and nothing returns ipcRenderer or its methods.
contextBridge.exposeInMainWorld("electronAPI", {
  onDeeplink: callback => {
    ipcRenderer.on("deeplinkURL", (_event, url) => callback(url));
  },

  // The computer went to sleep or its screen locked, or it woke or unlocked again: the page locks
  // an open wallet. The message carries nothing.
  onLockRequested: callback => {
    ipcRenderer.on("lock-requested", () => callback());
  },

  // Notify UI if app update is available to be installed.
  // The main process repeats the notification, or the announcement below, if the update was found before
  // this listener existed.
  onAppUpdateDownloaded: callback => {
    ipcRenderer.on("app-update-downloaded", () => callback());
    ipcRenderer.send("app-update-listener-ready");
  },

  // Notify UI of a newer version that this build cannot verify, so it is not installed: only its
  // version and release page.
  onAppUpdateAnnounced: callback => {
    ipcRenderer.on("app-update-announced", (_event, update) => callback(update));
  },

  // Ask Electron to install the downloaded update and quit. Rejects when it cannot.
  installAppUpdateAndQuit: async () => {
    await ipcRenderer.invoke("install-app-update");
  },

  // Rejects when the text did not reach the clipboard.
  clipboardWriteText: async text => {
    await ipcRenderer.invoke("clipboard-write", text);
  },
  clipboardClear: () => {
    ipcRenderer.send("clipboard-clear");
  },

  // Off-boarding, once the page has cleared its own storage: ask the main process to clear what
  // the page cannot. The answer says whether everything was cleared.
  wipeLocalData: () => ipcRenderer.invoke("wipe-local-data"),

  // Ask the main process to save this page, as it prints, as a PDF where the user chooses. Only
  // the suggested file name goes along; the answer says whether it was saved, cancelled or failed.
  saveReportAsPdf: suggestedName => ipcRenderer.invoke("save-report-pdf", String(suggestedName)),
});

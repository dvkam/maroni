// Sender check for every IPC channel of the Electron main process.
//
// Kept free of Electron imports so it can be unit-tested in plain Node
// (src/electron/ipcGuard.test.ts). electron.js registers every channel through createIpcGuard, so a
// handler only ever sees messages from the app's own page in the main window, whatever else the
// window loads or embeds.
const { hasAppOrigin } = require("./navigationPolicy");

/** The only thing a refused sender learns: no channel names, no reason. */
const REFUSED = "Request refused";

/** @returns {Error} */
const refusedError = () => new Error(REFUSED);

/**
 * Whether an IPC message comes from the main frame of the app's main window while it shows the app.
 *
 * Electron (IpcMainEvent and IpcMainInvokeEvent): `event.sender` is the WebContents the message came
 * from and `event.senderFrame` the WebFrameMain that sent it, or null once that frame has navigated
 * or been destroyed. A WebFrameMain is the top frame when its `parent` is null; distinct WebFrameMain
 * objects for the same frame share `processId` and `routingId`, so those identify the WebContents'
 * `mainFrame`. The frame's `origin` is checked rather than its URL: about:blank, blob: and sandboxed
 * documents do not say who controls them. Reading a destroyed frame or WebContents can throw; that
 * refuses the message too.
 *
 * @param {any} event the IpcMainEvent or IpcMainInvokeEvent
 * @param {{ mainWebContents: any, appOrigin: string }} context the main window's WebContents (null
 *   when there is no window) and the value returned by appOriginOf
 * @returns {boolean}
 */
const isTrustedSender = (event, { mainWebContents, appOrigin }) => {
  try {
    if (!mainWebContents || mainWebContents.isDestroyed() || event?.sender !== mainWebContents) {
      return false;
    }
    const frame = event.senderFrame;
    if (!frame || frame.isDestroyed() || frame.detached) {
      return false;
    }
    const mainFrame = mainWebContents.mainFrame;
    return (
      frame.parent === null &&
      frame.processId === mainFrame.processId &&
      frame.routingId === mainFrame.routingId &&
      hasAppOrigin(frame.origin, appOrigin)
    );
  } catch {
    return false;
  }
};

/**
 * `handle` and `on` with the shape of ipcMain.handle and ipcMain.on. A message from a sender that
 * isTrustedSender refuses never reaches the handler: `on` drops it, and the renderer's invoke for
 * `handle` rejects with a generic error.
 *
 * onRefused is told the channel of every refused message, so the main process can log it: a
 * refused `on` message leaves no other trace, and the renderer cannot tell a refused sender from a
 * handler that refused its arguments. It never changes the outcome, even when it throws.
 *
 * @param {{
 *   ipcMain: { handle: Function, on: Function },
 *   isTrustedSender: (event: any) => boolean,
 *   onRefused?: (channel: string) => void,
 * }} options
 */
const createIpcGuard = ({ ipcMain, isTrustedSender: trusts, onRefused }) => {
  const isTrusted = (channel, event) => {
    let trusted;
    try {
      trusted = trusts(event) === true;
    } catch {
      trusted = false;
    }
    if (!trusted) {
      try {
        onRefused?.(channel);
      } catch {
        // The message stays refused whatever the callback does.
      }
    }
    return trusted;
  };

  return Object.freeze({
    /**
     * @param {string} channel
     * @param {(event: any, ...args: any[]) => unknown} handler
     */
    handle: (channel, handler) =>
      ipcMain.handle(channel, async (event, ...args) => {
        if (!isTrusted(channel, event)) {
          throw refusedError();
        }
        return handler(event, ...args);
      }),

    /**
     * @param {string} channel
     * @param {(event: any, ...args: any[]) => void} listener
     */
    on: (channel, listener) =>
      ipcMain.on(channel, (event, ...args) => {
        if (isTrusted(channel, event)) {
          listener(event, ...args);
        }
      }),
  });
};

module.exports = { createIpcGuard, isTrustedSender, refusedError };

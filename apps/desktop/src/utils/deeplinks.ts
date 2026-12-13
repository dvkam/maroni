/**
 * The links the main process hands the page (maroni:// and umami://), held while nothing can
 * handle them.
 *
 * The page listens from its start, once: the main process sends a link that opened the app as
 * soon as the window is ready, which is while the lock screen shows. The latest such link is kept
 * in memory and handed over once the wallet is open and the router's handler registers
 * (`useDeeplinkHandler`). A sign-in link (`auth/`) is dropped instead: while the wallet is locked
 * no sign-in can be waiting for it.
 */

type Handler = (url: string) => void;

type DeeplinkBridge = { readonly onDeeplink: (callback: (url: string) => void) => void };

let handler: Handler | null = null;
let held: string | null = null;
let listening = false;

/** On Windows a link starts with `:///` where the other systems have `://`. */
export const normalizeDeeplink = (rawUrl: string) => rawUrl.replace(":///", "://");

export const isSignInLink = (url: string) =>
  url.startsWith("umami://auth/") || url.startsWith("maroni://auth/");

const deliver = (rawUrl: string) => {
  if (handler !== null) {
    handler(rawUrl);
    return;
  }
  if (!isSignInLink(normalizeDeeplink(rawUrl))) {
    held = rawUrl;
  }
};

/** Starts listening to the main process's links; once per page, whatever calls it. */
export const listenToDeeplinks = (bridge: DeeplinkBridge | undefined) => {
  if (listening || bridge === undefined) {
    return;
  }
  listening = true;
  bridge.onDeeplink(deliver);
};

/**
 * Makes `next` the handler of every link from now on, and hands it the link held meanwhile.
 * Returns a function that takes it away again.
 */
export const handleDeeplinksWith = (next: Handler): (() => void) => {
  handler = next;
  const waiting = held;
  held = null;
  if (waiting !== null) {
    next(waiting);
  }
  return () => {
    if (handler === next) {
      handler = null;
    }
  };
};

/** For tests: forgets the handler, the held link and the listener. */
export const resetDeeplinks = () => {
  handler = null;
  held = null;
  listening = false;
};

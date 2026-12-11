/** The window's localStorage, or undefined where there is no window or the browser refuses it. */
export const localStorageOf = (host: Window | undefined): Storage | undefined => {
  try {
    return host?.localStorage;
  } catch {
    return undefined;
  }
};

export const browserWindow = (): Window | undefined =>
  typeof window === "undefined" ? undefined : window;

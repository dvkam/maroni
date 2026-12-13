export {};

declare global {
  interface Window {
    electronAPI: {
      clipboardWriteText: (text: string) => Promise<void>;
      clipboardClear: () => void;
      onDeeplink: (callback: (url: string) => void) => void;
      /**
       * Calls back when the computer goes to sleep or its screen locks, and again when it wakes
       * or its screen unlocks: the open wallet locks then.
       */
      onLockRequested: (callback: () => void) => void;
      onAppUpdateDownloaded: (callback: () => void) => void;
      onAppUpdateAnnounced: (
        callback: (update: { version: string; releasePage: string }) => void
      ) => void;
      installAppUpdateAndQuit: () => Promise<void>;
      /**
       * Off-boarding, once the page has cleared its own storage: clears the session's storage
       * and cache and removes the app's files in its data folder, the log included. Resolves to
       * "incomplete" when anything may remain; rejects only when the main process refuses.
       */
      wipeLocalData: () => Promise<{ status: "wiped" } | { status: "incomplete" }>;
      /**
       * Asks where to save a PDF, suggesting `suggestedName`, and saves this window's page there
       * as it prints. Resolves to how that ended; rejects only when the main process refuses.
       */
      saveReportAsPdf: (
        suggestedName: string
      ) => Promise<
        { status: "saved"; filename: string } | { status: "cancelled" } | { status: "failed" }
      >;
    };
  }
}

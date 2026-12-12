export {};

declare global {
  interface Window {
    electronAPI: {
      clipboardWriteText: (text: string) => Promise<void>;
      clipboardClear: () => void;
      onDeeplink: (callback: (url: string) => void) => void;
      onAppUpdateDownloaded: (callback: () => void) => void;
      onAppUpdateAnnounced: (
        callback: (update: { version: string; releasePage: string }) => void
      ) => void;
      installAppUpdateAndQuit: () => Promise<void>;
      getBackupData: () => Promise<Record<string, string> | undefined>;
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

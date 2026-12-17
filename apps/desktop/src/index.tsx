/* istanbul ignore file */
import "@maroni/components/styles.css";
import "./index.css";

import {
  AccountSaveRecovery,
  applyStoredDisplayPreferences,
  installMaroniUi,
} from "@maroni/components";
import { MaroniStoreProvider, errorsActions } from "@maroni/state";
import { createErrorContextLogger, getLogger, setLogger } from "@maroni/utils";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "react-error-boundary";

import { CommandBus } from "./commands/CommandBus";
import { ErrorPage } from "./components/ErrorPage";
import { ReactQueryProvider, queryClient } from "./providers/ReactQueryProvider";
import { MaroniTheme } from "./providers/MaroniTheme";
import { Router } from "./Router";
import { router } from "./routerConfig";
import { listenToDeeplinks } from "./utils/deeplinks";
import { store } from "./utils/store";
import { vault } from "./vault/appVault";
import { watchLockTriggers } from "./vault/lockTriggers";
import { VaultGate } from "./vault/VaultGate";

setLogger(
  createErrorContextLogger(errorContext => {
    store.dispatch(errorsActions.add(errorContext));
  })
);

const logError = (error: Error, info: { componentStack?: string | null }) => {
  getLogger().error(error.message, { error, stacktrace: String(info.componentStack) });
};

// is used in e2e tests to simplify state reading
Object.defineProperty(window, "reduxStore", { value: store });
Object.defineProperty(window, "queryClient", { value: queryClient });

// From the start, so that a link that opened the app is held while the wallet is locked.
const { electronAPI } = window as { electronAPI?: Window["electronAPI"] };
listenToDeeplinks(electronAPI);
// Locks the open wallet after a while without use, and when the computer sleeps or its screen
// locks.
watchLockTriggers(vault, {
  lockRequests: electronAPI,
  report: message => {
    getLogger().error(message);
  },
});

const root = createRoot(document.getElementById("root") as HTMLElement);
applyStoredDisplayPreferences(window);
installMaroniUi(window);
// The error page and the commands are above the vault's gate: they work on the lock screen too.
root.render(
  <StrictMode>
    <MaroniTheme>
      <MaroniStoreProvider store={store}>
        <ErrorBoundary fallback=<ErrorPage /> onError={logError}>
          <ReactQueryProvider>
            <AccountSaveRecovery onLeave={() => window.location.reload()} />
            <CommandBus router={router} vault={vault}>
              <VaultGate vault={vault}>
                <Router />
              </VaultGate>
            </CommandBus>
            {/* Uncomment to use react-query devtools */}
            {/* <ReactQueryDevtools initialIsOpen={true} /> */}
          </ReactQueryProvider>
        </ErrorBoundary>
      </MaroniStoreProvider>
    </MaroniTheme>
  </StrictMode>
);

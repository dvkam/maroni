import "@maroni/components/styles.css";
import { RouterProvider } from "@tanstack/react-router";
import {
  AccountSaveRecovery,
  applyStoredDisplayPreferences,
  installMaroniUi,
} from "@maroni/components";
import { errorsActions } from "@maroni/state";
import { createErrorContextLogger, getLogger, setLogger } from "@maroni/utils";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { ErrorBoundary } from "react-error-boundary";

import { ErrorPage } from "./components/ErrorPage";
import { ReactQueryProvider } from "./providers/ReactQueryProvider";
import { ReduxStore } from "./providers/ReduxStore";
import { MaroniTheme } from "./providers/MaroniTheme";
import { router } from "./router";
import { leaveUnsavedAccount, store } from "./utils/store";

import "./index.css";

setLogger(
  createErrorContextLogger(errorContext => {
    store.dispatch(errorsActions.add(errorContext));
  })
);
const logError = (error: Error, info: { componentStack?: string | null }) => {
  getLogger().error(error.message, { error, stacktrace: String(info.componentStack) });
};

applyStoredDisplayPreferences(window);
installMaroniUi(window);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MaroniTheme>
      <ReduxStore>
        <ErrorBoundary fallback=<ErrorPage /> onError={logError}>
          <ReactQueryProvider>
            <AccountSaveRecovery onLeave={leaveUnsavedAccount} />
            <RouterProvider router={router} />
            {/* Uncomment to use react-query devtools */}
            {/* <ReactQueryDevtools initialIsOpen={true} /> */}
          </ReactQueryProvider>
        </ErrorBoundary>
      </ReduxStore>
    </MaroniTheme>
  </StrictMode>
);

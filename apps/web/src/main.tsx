import "@umami/components/styles.css";
import { RouterProvider } from "@tanstack/react-router";
import { installUmamiUi } from "@umami/components";
import { errorsActions } from "@umami/state";
import { getErrorContext } from "@umami/utils";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { ErrorBoundary } from "react-error-boundary";

import { ErrorPage } from "./components/ErrorPage";
import { ReactQueryProvider } from "./providers/ReactQueryProvider";
import { ReduxStore } from "./providers/ReduxStore";
import { UmamiTheme } from "./providers/UmamiTheme";
import { router } from "./router";
import { store } from "./utils/store";

import "./utils/sentry";
import "./index.scss";

// TODO: Move to a hook in @umami/state
const logError = (error: Error, info: { componentStack?: string | null }) => {
  const errorContext = { ...getErrorContext(error), stacktrace: String(info.componentStack) };
  store.dispatch(errorsActions.add(errorContext));
};

installUmamiUi(window);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <UmamiTheme>
      <ReduxStore>
        <ErrorBoundary fallback=<ErrorPage /> onError={logError}>
          <ReactQueryProvider>
            <RouterProvider router={router} />
            {/* Uncomment to use react-query devtools */}
            {/* <ReactQueryDevtools initialIsOpen={true} /> */}
          </ReactQueryProvider>
        </ErrorBoundary>
      </ReduxStore>
    </UmamiTheme>
  </StrictMode>
);

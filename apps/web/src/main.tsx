import "@maroni/components/styles.css";
import { RouterProvider } from "@tanstack/react-router";
import { installUmamiUi } from "@maroni/components";
import { errorsActions } from "@maroni/state";
import { getErrorContext } from "@maroni/utils";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { ErrorBoundary } from "react-error-boundary";

import { ErrorPage } from "./components/ErrorPage";
import { ReactQueryProvider } from "./providers/ReactQueryProvider";
import { ReduxStore } from "./providers/ReduxStore";
import { UmamiTheme } from "./providers/UmamiTheme";
import { router } from "./router";
import { store } from "./utils/store";

import "./index.scss";

void import("./utils/sentry");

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

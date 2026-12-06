import { DynamicDisclosureProvider, installUmamiUi } from "@umami/components";
import { errorsActions } from "@umami/state";
import { getErrorContext } from "@umami/utils";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { ErrorBoundary } from "react-error-boundary";
import { BrowserRouter } from "react-router-dom";

import { AnalyticsConsent } from "./components/AnalyticsConsent";
import { App } from "./components/App";
import { ErrorPage } from "./components/ErrorPage";
import { ReactQueryProvider } from "./providers/ReactQueryProvider";
import { ReduxStore } from "./providers/ReduxStore";
import { UmamiTheme } from "./providers/UmamiTheme";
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
        <ErrorBoundary fallback={<ErrorPage />} onError={logError}>
          <ReactQueryProvider>
            <BrowserRouter>
              <DynamicDisclosureProvider>
                <App />
                <AnalyticsConsent />
              </DynamicDisclosureProvider>
            </BrowserRouter>
            {/* Uncomment to use react-query devtools */}
            {/* <ReactQueryDevtools initialIsOpen={true} /> */}
          </ReactQueryProvider>
        </ErrorBoundary>
      </ReduxStore>
    </UmamiTheme>
  </StrictMode>
);

/* istanbul ignore file */
import "@maroni/components/styles.css";
import "./index.css";

import { installMaroniUi } from "@maroni/components";
import { errorsActions } from "@maroni/state";
import { createErrorContextLogger, getLogger, setLogger } from "@maroni/utils";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "react-error-boundary";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";

import { ErrorPage } from "./components/ErrorPage";
import { Loader } from "./components/Loader/Loader";
import { ReactQueryProvider, queryClient } from "./providers/ReactQueryProvider";
import { MaroniTheme } from "./providers/MaroniTheme";
import { Router } from "./Router";
import { persistor } from "./utils/persistor";
import { store } from "./utils/store";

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

const root = createRoot(document.getElementById("root") as HTMLElement);
installMaroniUi(window);
root.render(
  <StrictMode>
    <MaroniTheme>
      <Provider store={store}>
        <PersistGate loading=<Loader /> persistor={persistor}>
          <ErrorBoundary fallback=<ErrorPage /> onError={logError}>
            <ReactQueryProvider>
              <Router />
              {/* Uncomment to use react-query devtools */}
              {/* <ReactQueryDevtools initialIsOpen={true} /> */}
            </ReactQueryProvider>
          </ErrorBoundary>
        </PersistGate>
      </Provider>
    </MaroniTheme>
  </StrictMode>
);

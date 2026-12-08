import "@maroni/components/styles.css";
import { installMaroniUi } from "@maroni/components";
import { ColorModeScript, MaroniUiProvider } from "@maroni/components/ui";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";

import { EmbeddedComponent } from "./EmbeddedComponent";
import theme from "./imported/style/theme";
import { EmbedAppProvider } from "./EmbedAppContext";
import "./main.css";
import { LoginModalProvider } from "./LoginModalContext";
import { OperationModalProvider } from "./OperationModalContext";
import { SignPayloadModalProvider } from "./SignPayloadModalContext";

installMaroniUi(window);
const rootElement = document.getElementById("root");
ReactDOM.createRoot(rootElement!).render(
  <StrictMode>
    <MaroniUiProvider appTheme="embed" initialColorMode={theme.config.initialColorMode}>
      <EmbedAppProvider>
        <LoginModalProvider>
          <OperationModalProvider>
            <SignPayloadModalProvider>
              <ColorModeScript initialColorMode={theme.config.initialColorMode} />
              <EmbeddedComponent />
            </SignPayloadModalProvider>
          </OperationModalProvider>
        </LoginModalProvider>
      </EmbedAppProvider>
    </MaroniUiProvider>
  </StrictMode>
);

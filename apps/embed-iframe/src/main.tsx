import "@maroni/components/styles.css";
import { installUmamiUi } from "@maroni/components";
import { ColorModeScript, UmamiUiProvider } from "@maroni/components/ui";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";

import { EmbeddedComponent } from "./EmbeddedComponent";
import theme from "./imported/style/theme";
import { EmbedAppProvider } from "./EmbedAppContext";
import "./main.scss";
import { LoginModalProvider } from "./LoginModalContext";
import { OperationModalProvider } from "./OperationModalContext";

import { Analytics } from "@vercel/analytics/react";
import { SignPayloadModalProvider } from "./SignPayloadModalContext";

installUmamiUi(window);
const rootElement = document.getElementById("root");
ReactDOM.createRoot(rootElement!).render(
  <StrictMode>
    <UmamiUiProvider appTheme="embed" initialColorMode={theme.config.initialColorMode}>
      <EmbedAppProvider>
        <LoginModalProvider>
          <OperationModalProvider>
            <SignPayloadModalProvider>
              <ColorModeScript initialColorMode={theme.config.initialColorMode} />
              <EmbeddedComponent />
              <Analytics />
            </SignPayloadModalProvider>
          </OperationModalProvider>
        </LoginModalProvider>
      </EmbedAppProvider>
    </UmamiUiProvider>
  </StrictMode>
);

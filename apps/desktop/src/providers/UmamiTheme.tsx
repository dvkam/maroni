import { ColorModeScript, UmamiUiProvider, useToast } from "@maroni/components/ui";
import { ToastProvider } from "@maroni/utils";
import { type PropsWithChildren } from "react";

import theme from "../style/theme";

const ToastBridge = ({ children }: PropsWithChildren) => {
  const toast = useToast();
  return <ToastProvider toast={toast}>{children}</ToastProvider>;
};

export const UmamiTheme = ({ children }: PropsWithChildren) => (
  <UmamiUiProvider appTheme="desktop" initialColorMode={theme.config.initialColorMode}>
    <ToastBridge>
      <ColorModeScript initialColorMode={theme.config.initialColorMode} />
      {children}
    </ToastBridge>
  </UmamiUiProvider>
);

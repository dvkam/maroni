import { ColorModeScript, UmamiUiProvider, useToast } from "@maroni/components/ui";
import { ToastProvider } from "@maroni/utils";
import { type PropsWithChildren } from "react";
import "focus-visible/dist/focus-visible";

import { CustomToast } from "../components/CustomToast";
import theme from "../styles/theme";

const ToastBridge = ({ children }: PropsWithChildren) => {
  const toast = useToast({ render: CustomToast });
  return <ToastProvider toast={toast}>{children}</ToastProvider>;
};

export const UmamiTheme = ({ children }: PropsWithChildren) => (
  <UmamiUiProvider appTheme="web" initialColorMode={theme.config.initialColorMode}>
    <ToastBridge>
      <ColorModeScript initialColorMode={theme.config.initialColorMode} />
      {children}
    </ToastBridge>
  </UmamiUiProvider>
);

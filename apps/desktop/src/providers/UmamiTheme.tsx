import { ChakraProvider, ColorModeScript, useToast } from "@chakra-ui/react";
import { ToastProvider } from "@umami/utils";
import { type PropsWithChildren } from "react";

import theme from "../style/theme";

export const UmamiTheme = ({ children }: PropsWithChildren) => {
  const toast = useToast();

  return (
    <ToastProvider toast={toast}>
      <ChakraProvider theme={theme}>
        <ColorModeScript initialColorMode={theme["config"].initialColorMode} />
        {children}
      </ChakraProvider>
    </ToastProvider>
  );
};

import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import { type PropsWithChildren } from "react";

import { type ColorMode, ColorModeProvider } from "./ColorModeContext";
import { UmamiToastProvider } from "./Toast";

export type UmamiUiProviderProps = PropsWithChildren<{
  initialColorMode?: ColorMode | undefined;
  appTheme?: "web" | "desktop" | "embed" | undefined;
}>;

export const UmamiUiProvider = ({
  children,
  initialColorMode = "dark",
  appTheme,
}: UmamiUiProviderProps) => (
  <ColorModeProvider appTheme={appTheme} initialColorMode={initialColorMode}>
    <BaseTooltip.Provider>
      <UmamiToastProvider>{children}</UmamiToastProvider>
    </BaseTooltip.Provider>
  </ColorModeProvider>
);

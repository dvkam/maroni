import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import { type PropsWithChildren } from "react";

import { type AppTheme } from "./appTheme";
import { type ColorMode, ColorModeProvider } from "./ColorModeContext";
import { MaroniToastProvider } from "./Toast";

export type MaroniUiProviderProps = PropsWithChildren<{
  initialColorMode?: ColorMode | undefined;
  appTheme?: AppTheme | undefined;
}>;

export const MaroniUiProvider = ({
  children,
  initialColorMode = "dark",
  appTheme,
}: MaroniUiProviderProps) => (
  <ColorModeProvider appTheme={appTheme} initialColorMode={initialColorMode}>
    <BaseTooltip.Provider>
      <MaroniToastProvider>{children}</MaroniToastProvider>
    </BaseTooltip.Provider>
  </ColorModeProvider>
);

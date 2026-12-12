import { createContext, useContext } from "react";

/** The app a screen belongs to, whose theme the shared components take their looks from. */
export type AppTheme = "web" | "desktop" | "embed";

export const AppThemeContext = createContext<AppTheme | undefined>(undefined);

type ButtonDefaults = { readonly variant?: string; readonly size: string };

/**
 * What a Button is when its props leave the variant or the size out, per app. On the desktop it
 * is the filled primary button at the desktop's medium height, so a new desktop button is right
 * without being told; a button that is quieter on purpose names its variant. The web and the
 * embedded apps keep a plain button at the large height.
 */
const BUTTON_DEFAULTS: Readonly<Record<AppTheme, ButtonDefaults>> = {
  web: { size: "lg" },
  desktop: { variant: "primary", size: "md" },
  embed: { size: "lg" },
};

/** The variant and size the app's theme gives a Button that names neither. */
export const useButtonDefaults = (): ButtonDefaults =>
  BUTTON_DEFAULTS[useContext(AppThemeContext) ?? "web"];

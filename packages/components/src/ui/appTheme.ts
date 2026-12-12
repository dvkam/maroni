import { createContext, useContext } from "react";

/** The app a screen belongs to, whose theme the shared components take their looks from. */
export type AppTheme = "web" | "desktop" | "embed";

export const AppThemeContext = createContext<AppTheme | undefined>(undefined);

type ButtonDefaults = { readonly variant?: string; readonly size: string };

/**
 * What a Button is when its props leave the variant or the size out, per app, so that a button
 * is right without being told and one that differs on purpose names its variant. On the desktop
 * it is the filled primary button at the desktop's medium height; on the web, the solid one (a
 * light grey fill inside a thin border of its text colour) at the large height; in the embedded
 * app, its own primary (white inside a grey border) at its medium height.
 */
const BUTTON_DEFAULTS: Readonly<Record<AppTheme, ButtonDefaults>> = {
  web: { variant: "solid", size: "lg" },
  desktop: { variant: "primary", size: "md" },
  embed: { variant: "primary", size: "md" },
};

/** The variant and size the app's theme gives a Button that names neither. */
export const useButtonDefaults = (): ButtonDefaults =>
  BUTTON_DEFAULTS[useContext(AppThemeContext) ?? "web"];

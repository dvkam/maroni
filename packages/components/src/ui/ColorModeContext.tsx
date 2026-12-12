import {
  type PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { type AppTheme, AppThemeContext } from "./appTheme";
import { browserWindow, localStorageOf } from "./storage";

export type ColorMode = "light" | "dark";

export type ColorModeContextValue = {
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
};

const STORAGE_KEY = "maroni-color-mode";

/** The colour mode the user chose, if `storage` holds one. */
export const readStoredColorMode = (storage: Storage | undefined): ColorMode | undefined => {
  try {
    const stored = storage?.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : undefined;
  } catch {
    // Ignore storage read failures in restricted environments
    return undefined;
  }
};

const readColorMode = (fallback: ColorMode): ColorMode =>
  readStoredColorMode(localStorageOf(browserWindow())) ?? fallback;

const ColorModeContext = createContext<ColorModeContextValue>({
  colorMode: "dark",
  setColorMode: () => {},
  toggleColorMode: () => {},
});

export type ColorModeProviderProps = PropsWithChildren<{
  initialColorMode?: ColorMode | undefined;
  appTheme?: AppTheme | undefined;
}>;

export const ColorModeProvider = ({
  children,
  initialColorMode = "dark",
  appTheme,
}: ColorModeProviderProps) => {
  const [colorMode, setColorModeState] = useState<ColorMode>(() => readColorMode(initialColorMode));

  const setColorMode = useCallback((next: ColorMode) => {
    setColorModeState(next);
    try {
      if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
        window.localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
      // Ignore storage write failures
    }
  }, []);

  const toggleColorMode = useCallback(() => {
    setColorModeState(prev => {
      const next: ColorMode = prev === "dark" ? "light" : "dark";
      try {
        if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
          window.localStorage.setItem(STORAGE_KEY, next);
        }
      } catch {
        // Ignore storage write failures
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset["theme"] = colorMode;
      if (appTheme) {
        document.documentElement.dataset["appTheme"] = appTheme;
      }
    }
  }, [colorMode, appTheme]);

  const value = useMemo<ColorModeContextValue>(
    () => ({ colorMode, setColorMode, toggleColorMode }),
    [colorMode, setColorMode, toggleColorMode]
  );

  return (
    <ColorModeContext value={value}>
      <AppThemeContext value={appTheme}>{children}</AppThemeContext>
    </ColorModeContext>
  );
};

export const useColorMode = (): ColorModeContextValue => useContext(ColorModeContext);

export const useColorModeValue = <TLight, TDark>(
  lightValue: TLight,
  darkValue: TDark
): TLight | TDark => {
  const { colorMode } = useColorMode();
  return colorMode === "dark" ? darkValue : lightValue;
};

export const mode =
  <TLight, TDark>(lightValue: TLight, darkValue: TDark) =>
  (props: { colorMode: ColorMode }): TLight | TDark =>
    props.colorMode === "dark" ? darkValue : lightValue;

export const ColorModeScript = ({
  initialColorMode = "dark",
}: {
  initialColorMode?: ColorMode;
}) => {
  useEffect(() => {
    if (typeof document !== "undefined" && !document.documentElement.dataset["theme"]) {
      document.documentElement.dataset["theme"] = readColorMode(initialColorMode);
    }
  }, [initialColorMode]);
  return null;
};

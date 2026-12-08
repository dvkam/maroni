import {
  type PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type ColorMode = "light" | "dark";

export type ColorModeContextValue = {
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
};

const STORAGE_KEY = "maroni-color-mode";

const readStoredColorMode = (fallback: ColorMode): ColorMode => {
  try {
    if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "light" || stored === "dark") {
        return stored;
      }
    }
  } catch {
    // Ignore storage read failures in restricted environments
  }
  return fallback;
};

const ColorModeContext = createContext<ColorModeContextValue>({
  colorMode: "dark",
  setColorMode: () => {},
  toggleColorMode: () => {},
});

export type ColorModeProviderProps = PropsWithChildren<{
  initialColorMode?: ColorMode | undefined;
  appTheme?: "web" | "desktop" | "embed" | undefined;
}>;

export const ColorModeProvider = ({
  children,
  initialColorMode = "dark",
  appTheme,
}: ColorModeProviderProps) => {
  const [colorMode, setColorModeState] = useState<ColorMode>(() =>
    readStoredColorMode(initialColorMode)
  );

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

  return <ColorModeContext value={value}>{children}</ColorModeContext>;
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
      document.documentElement.dataset["theme"] = readStoredColorMode(initialColorMode);
    }
  }, [initialColorMode]);
  return null;
};

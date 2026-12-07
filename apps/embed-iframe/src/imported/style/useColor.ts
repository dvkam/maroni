import { mode, useColorMode } from "@maroni/components/ui";
import { type CSSProperties, useCallback } from "react";

import { dark, light } from "./colors";

type ColorScheme = typeof light | typeof dark;
type GreyScale =
  | "50"
  | "100"
  | "200"
  | "300"
  | "400"
  | "450"
  | "500"
  | "600"
  | "700"
  | "800"
  | "900"
  | "black"
  | "white";
type Color = keyof Omit<ColorScheme, "grey">;
type ColorKey = Color | GreyScale | Exclude<CSSProperties["color"], undefined | null>;

const resolveFromPalette = (palette: ColorScheme, key: ColorKey): string => {
  const greyValue: unknown = Reflect.get(palette.grey, key);
  if (typeof greyValue === "string") {
    return greyValue;
  }
  const colorValue: unknown = Reflect.get(palette, key);
  if (typeof colorValue === "string") {
    return colorValue;
  }
  return key;
};

export const useColor = () => {
  const colorMode = useColorMode();

  return useCallback(
    (_light: ColorKey, _dark?: ColorKey): string => {
      const lightValue = resolveFromPalette(light, _light);
      const darkValue = resolveFromPalette(dark, _dark ?? _light);

      return mode(lightValue, darkValue)(colorMode);
    },
    [colorMode]
  );
};

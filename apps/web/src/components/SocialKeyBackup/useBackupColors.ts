import { useColor } from "../../styles/useColor";

/**
 * Status colours for key backup surfaces. The light values come from the design mocks; the dark
 * values keep the same hue with text contrast above 4.5:1 on the dark modal background.
 */
export const useBackupColors = () => {
  const color = useColor();

  return {
    text: color("900"),
    muted: color("600"),
    border: color("200", "100"),
    chip: color("100"),
    surface: color("white"),
    amberBg: color("#FDF1DC", "rgba(240, 179, 90, 0.14)"),
    amberText: color("#6B3A06", "#F5C98A"),
    amberIcon: color("#8A4B08", "#F0B35A"),
    greenBg: color("#E6F4EC", "rgba(111, 211, 154, 0.14)"),
    greenText: color("#14532F", "#A6E6C0"),
    greenIcon: color("#1C6B47", "#6FD39A"),
    error: color("#B42318", "#FDA29B"),
    accent: color("blue"),
    // For native controls such as the checkbox.
    scheme: color("light", "dark"),
  };
};

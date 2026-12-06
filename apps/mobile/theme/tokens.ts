export const colors = {
  background: "#FFFFFF",
  surface: "#F8F8FA",
  surfaceSubtle: "#F1F1F5",
  surfaceMuted: "#E1E1EF",
  border: "#D8D8E4",
  borderFocused: "#3B82F6",
  accentSubtle: "#EFF6FF",
  textPrimary: "#111827",
  textSecondary: "#333333",
  textMuted: "#6B7280",
  textOnPrimary: "#FFFFFF",
  primary: "#000000",
  primaryPressed: "#1F2937",
  link: "#2563EB",
  success: "#16A34A",
  danger: "#DC2626",
  overlay: "rgba(0, 0, 0, 0.5)",
  white: "#FFFFFF",
  black: "#000000",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  sheetTop: 40,
} as const;

export const radii = {
  sm: 6,
  md: 8,
  lg: 12,
  xl: 15,
  pill: 100,
} as const;

export const fontSizes = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 20,
  xxl: 24,
} as const;

export const fontWeights = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
} as const;

export type ThemeColors = typeof colors;
export type ThemeSpacing = typeof spacing;
export type ThemeRadii = typeof radii;
export type ThemeFontSizes = typeof fontSizes;
export type ThemeFontWeights = typeof fontWeights;

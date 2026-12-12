import { type CSSProperties, type ReactNode } from "react";

import { BREAKPOINTS, useBreakpoint } from "./breakpoints";
import styles from "./styles/ui.module.css";

export type ResponsiveObject<T> = {
  base?: T;
  sm?: T;
  md?: T;
  lg?: T;
  xl?: T;
  "2xl"?: T;
};

export type ResponsiveValue<T> = T | ResponsiveObject<T> | (T | null)[];

export type PseudoStyleProps = {
  background?: ResponsiveValue<string>;
  backgroundColor?: ResponsiveValue<string>;
  bg?: ResponsiveValue<string>;
  bgColor?: ResponsiveValue<string>;
  color?: ResponsiveValue<string>;
  borderColor?: ResponsiveValue<string>;
  opacity?: ResponsiveValue<number | string>;
  textDecoration?: ResponsiveValue<string>;
  stroke?: ResponsiveValue<string>;
  fill?: ResponsiveValue<string>;
  border?: ResponsiveValue<string>;
  boxShadow?: ResponsiveValue<string>;
  cursor?: ResponsiveValue<string>;
  transform?: ResponsiveValue<string>;
  paddingRight?: ResponsiveValue<string | number>;
  _disabled?: PseudoStyleProps;
  _dark?: PseudoStyleProps;
  _hover?: PseudoStyleProps;
  [key: string]: unknown;
};

export type ThemingProps = {
  variant?: string;
  size?: ResponsiveValue<string>;
  colorScheme?: string;
};

export type StyleProps = {
  // Layout & sizing
  width?: ResponsiveValue<string | number>;
  w?: ResponsiveValue<string | number>;
  minWidth?: ResponsiveValue<string | number>;
  minW?: ResponsiveValue<string | number>;
  maxWidth?: ResponsiveValue<string | number>;
  maxW?: ResponsiveValue<string | number>;
  height?: ResponsiveValue<string | number>;
  h?: ResponsiveValue<string | number>;
  minHeight?: ResponsiveValue<string | number>;
  minH?: ResponsiveValue<string | number>;
  maxHeight?: ResponsiveValue<string | number>;
  maxH?: ResponsiveValue<string | number>;
  boxSize?: ResponsiveValue<string | number>;
  display?: ResponsiveValue<CSSProperties["display"]>;
  d?: ResponsiveValue<CSSProperties["display"]>;
  overflow?: ResponsiveValue<CSSProperties["overflow"]>;
  overflowX?: ResponsiveValue<CSSProperties["overflowX"]>;
  overflowY?: ResponsiveValue<CSSProperties["overflowY"]>;
  visibility?: ResponsiveValue<CSSProperties["visibility"]>;
  verticalAlign?: ResponsiveValue<CSSProperties["verticalAlign"]>;
  boxSizing?: ResponsiveValue<CSSProperties["boxSizing"]>;
  objectFit?: ResponsiveValue<CSSProperties["objectFit"]>;
  objectPosition?: ResponsiveValue<CSSProperties["objectPosition"]>;

  // Spacing
  margin?: ResponsiveValue<string | number>;
  m?: ResponsiveValue<string | number>;
  marginTop?: ResponsiveValue<string | number>;
  mt?: ResponsiveValue<string | number>;
  marginRight?: ResponsiveValue<string | number>;
  mr?: ResponsiveValue<string | number>;
  marginBottom?: ResponsiveValue<string | number>;
  mb?: ResponsiveValue<string | number>;
  marginLeft?: ResponsiveValue<string | number>;
  ml?: ResponsiveValue<string | number>;
  marginX?: ResponsiveValue<string | number>;
  mx?: ResponsiveValue<string | number>;
  marginY?: ResponsiveValue<string | number>;
  my?: ResponsiveValue<string | number>;
  marginStart?: ResponsiveValue<string | number>;
  marginEnd?: ResponsiveValue<string | number>;
  padding?: ResponsiveValue<string | number>;
  p?: ResponsiveValue<string | number>;
  paddingTop?: ResponsiveValue<string | number>;
  pt?: ResponsiveValue<string | number>;
  paddingRight?: ResponsiveValue<string | number>;
  pr?: ResponsiveValue<string | number>;
  paddingBottom?: ResponsiveValue<string | number>;
  pb?: ResponsiveValue<string | number>;
  paddingLeft?: ResponsiveValue<string | number>;
  pl?: ResponsiveValue<string | number>;
  paddingX?: ResponsiveValue<string | number>;
  px?: ResponsiveValue<string | number>;
  paddingY?: ResponsiveValue<string | number>;
  py?: ResponsiveValue<string | number>;
  paddingStart?: ResponsiveValue<string | number>;
  paddingEnd?: ResponsiveValue<string | number>;

  // Flexbox & Grid
  alignItems?: ResponsiveValue<CSSProperties["alignItems"]>;
  align?: ResponsiveValue<CSSProperties["alignItems"]>;
  alignSelf?: ResponsiveValue<CSSProperties["alignSelf"]>;
  alignContent?: ResponsiveValue<CSSProperties["alignContent"]>;
  justifyItems?: ResponsiveValue<CSSProperties["justifyItems"]>;
  justifyContent?: ResponsiveValue<CSSProperties["justifyContent"]>;
  justify?: ResponsiveValue<CSSProperties["justifyContent"]>;
  justifySelf?: ResponsiveValue<CSSProperties["justifySelf"]>;
  flex?: ResponsiveValue<CSSProperties["flex"]>;
  flexDirection?: ResponsiveValue<CSSProperties["flexDirection"]>;
  flexDir?: ResponsiveValue<CSSProperties["flexDirection"]>;
  direction?: ResponsiveValue<CSSProperties["flexDirection"]>;
  flexWrap?: ResponsiveValue<CSSProperties["flexWrap"]>;
  wrap?: ResponsiveValue<CSSProperties["flexWrap"]>;
  flexGrow?: ResponsiveValue<CSSProperties["flexGrow"]>;
  flexShrink?: ResponsiveValue<CSSProperties["flexShrink"]>;
  flexBasis?: ResponsiveValue<CSSProperties["flexBasis"]>;
  gap?: ResponsiveValue<string | number>;
  rowGap?: ResponsiveValue<string | number>;
  columnGap?: ResponsiveValue<string | number>;
  order?: ResponsiveValue<CSSProperties["order"]>;
  gridGap?: ResponsiveValue<string | number>;
  gridRowGap?: ResponsiveValue<string | number>;
  gridColumnGap?: ResponsiveValue<string | number>;
  gridColumn?: ResponsiveValue<CSSProperties["gridColumn"]>;
  gridRow?: ResponsiveValue<CSSProperties["gridRow"]>;
  gridAutoFlow?: ResponsiveValue<CSSProperties["gridAutoFlow"]>;
  gridAutoColumns?: ResponsiveValue<CSSProperties["gridAutoColumns"]>;
  gridAutoRows?: ResponsiveValue<CSSProperties["gridAutoRows"]>;
  gridTemplateColumns?: ResponsiveValue<CSSProperties["gridTemplateColumns"]>;
  gridTemplateRows?: ResponsiveValue<CSSProperties["gridTemplateRows"]>;
  gridTemplateAreas?: ResponsiveValue<CSSProperties["gridTemplateAreas"]>;
  gridArea?: ResponsiveValue<CSSProperties["gridArea"]>;
  colSpan?: ResponsiveValue<number>;
  rowSpan?: ResponsiveValue<number>;
  colStart?: ResponsiveValue<number>;
  colEnd?: ResponsiveValue<number>;
  rowStart?: ResponsiveValue<number>;
  rowEnd?: ResponsiveValue<number>;

  // Positioning
  position?: ResponsiveValue<CSSProperties["position"]>;
  pos?: ResponsiveValue<CSSProperties["position"]>;
  top?: ResponsiveValue<string | number>;
  right?: ResponsiveValue<string | number>;
  bottom?: ResponsiveValue<string | number>;
  left?: ResponsiveValue<string | number>;
  inset?: ResponsiveValue<string | number>;
  insetX?: ResponsiveValue<string | number>;
  insetY?: ResponsiveValue<string | number>;
  insetStart?: ResponsiveValue<string | number>;
  insetEnd?: ResponsiveValue<string | number>;
  zIndex?: ResponsiveValue<CSSProperties["zIndex"]>;

  // Colors & Backgrounds
  color?: ResponsiveValue<string>;
  background?: ResponsiveValue<string>;
  bg?: ResponsiveValue<string>;
  backgroundColor?: ResponsiveValue<string>;
  bgColor?: ResponsiveValue<string>;
  backgroundImage?: ResponsiveValue<string>;
  bgImage?: ResponsiveValue<string>;
  backgroundSize?: ResponsiveValue<string>;
  bgSize?: ResponsiveValue<string>;
  backgroundPosition?: ResponsiveValue<string>;
  bgPosition?: ResponsiveValue<string>;
  backgroundRepeat?: ResponsiveValue<string>;
  bgRepeat?: ResponsiveValue<string>;
  bgGradient?: ResponsiveValue<string>;
  fill?: ResponsiveValue<string>;
  stroke?: ResponsiveValue<string>;
  opacity?: ResponsiveValue<CSSProperties["opacity"]>;

  // Typography
  fontFamily?: ResponsiveValue<string>;
  fontSize?: ResponsiveValue<string | number>;
  fontWeight?: ResponsiveValue<CSSProperties["fontWeight"]>;
  lineHeight?: ResponsiveValue<string | number>;
  letterSpacing?: ResponsiveValue<string | number>;
  textAlign?: ResponsiveValue<CSSProperties["textAlign"]>;
  fontStyle?: ResponsiveValue<CSSProperties["fontStyle"]>;
  textTransform?: ResponsiveValue<CSSProperties["textTransform"]>;
  textDecoration?: ResponsiveValue<CSSProperties["textDecoration"]>;
  textOverflow?: ResponsiveValue<CSSProperties["textOverflow"]>;
  whiteSpace?: ResponsiveValue<CSSProperties["whiteSpace"]>;
  wordBreak?: ResponsiveValue<CSSProperties["wordBreak"]>;
  overflowWrap?: ResponsiveValue<CSSProperties["overflowWrap"]>;
  noOfLines?: ResponsiveValue<number>;
  isTruncated?: boolean;

  // Borders & Radii
  border?: ResponsiveValue<string | number>;
  borderWidth?: ResponsiveValue<string | number>;
  borderStyle?: ResponsiveValue<CSSProperties["borderStyle"]>;
  borderColor?: ResponsiveValue<string>;
  borderTop?: ResponsiveValue<string | number>;
  borderTopWidth?: ResponsiveValue<string | number>;
  borderTopColor?: ResponsiveValue<string>;
  borderRight?: ResponsiveValue<string | number>;
  borderRightWidth?: ResponsiveValue<string | number>;
  borderRightColor?: ResponsiveValue<string>;
  borderBottom?: ResponsiveValue<string | number>;
  borderBottomWidth?: ResponsiveValue<string | number>;
  borderBottomColor?: ResponsiveValue<string>;
  borderLeft?: ResponsiveValue<string | number>;
  borderLeftWidth?: ResponsiveValue<string | number>;
  borderLeftColor?: ResponsiveValue<string>;
  borderX?: ResponsiveValue<string | number>;
  borderY?: ResponsiveValue<string | number>;
  borderRadius?: ResponsiveValue<string | number>;
  rounded?: ResponsiveValue<string | number>;
  borderTopRadius?: ResponsiveValue<string | number>;
  borderBottomRadius?: ResponsiveValue<string | number>;
  borderLeftRadius?: ResponsiveValue<string | number>;
  borderRightRadius?: ResponsiveValue<string | number>;
  borderTopLeftRadius?: ResponsiveValue<string | number>;
  borderTopRightRadius?: ResponsiveValue<string | number>;
  borderBottomLeftRadius?: ResponsiveValue<string | number>;
  borderBottomRightRadius?: ResponsiveValue<string | number>;

  // Effects & Interaction
  boxShadow?: ResponsiveValue<string>;
  shadow?: ResponsiveValue<string>;
  outline?: ResponsiveValue<string>;
  cursor?: ResponsiveValue<CSSProperties["cursor"]>;
  pointerEvents?: ResponsiveValue<CSSProperties["pointerEvents"]>;
  userSelect?: ResponsiveValue<CSSProperties["userSelect"]>;
  transform?: ResponsiveValue<string>;
  transformOrigin?: ResponsiveValue<string>;
  transition?: ResponsiveValue<string>;
  filter?: ResponsiveValue<string>;
  backdropFilter?: ResponsiveValue<string>;
  resize?: ResponsiveValue<CSSProperties["resize"]>;
  listStyleType?: ResponsiveValue<CSSProperties["listStyleType"]>;
  listStylePosition?: ResponsiveValue<CSSProperties["listStylePosition"]>;

  // Pseudo / sx
  _hover?: PseudoStyleProps;
  _focus?: PseudoStyleProps;
  _focusVisible?: PseudoStyleProps;
  _active?: PseudoStyleProps;
  _disabled?: PseudoStyleProps;
  _checked?: PseudoStyleProps;
  _invalid?: PseudoStyleProps;
  _placeholder?: PseudoStyleProps;
  _last?: PseudoStyleProps;
  _first?: PseudoStyleProps;
  _notLast?: PseudoStyleProps;
  _odd?: PseudoStyleProps;
  _even?: PseudoStyleProps;
  _placeholderShown?: PseudoStyleProps;
  _dark?: PseudoStyleProps;
  _selected?: PseudoStyleProps;
  _expanded?: PseudoStyleProps;
  _focusWithin?: PseudoStyleProps;
  _groupHover?: PseudoStyleProps;
  _before?: PseudoStyleProps;
  _after?: PseudoStyleProps;
  aspectRatio?: ResponsiveValue<string | number>;
  textDecor?: ResponsiveValue<string>;
  sx?: Record<string, unknown>;
  css?: Record<string, unknown>;
};

export type ChakraProps = StyleProps;

const FONT_SIZE_TOKENS: Record<string, string> = {
  xs: "12px",
  sm: "14px",
  md: "16px",
  lg: "18px",
  xl: "20px",
  "2xl": "24px",
  "3xl": "30px",
  "4xl": "36px",
  "5xl": "48px",
  "6xl": "69px",
};

const RADIUS_TOKENS: Record<string, string> = {
  none: "0",
  sm: "2px",
  base: "4px",
  md: "6px",
  lg: "8px",
  xl: "12px",
  "2xl": "16px",
  "3xl": "24px",
  full: "9999px",
};

const SIZE_TOKENS: Record<string, string> = {
  full: "100%",
  "100%": "100%",
  fit: "fit-content",
  "fit-content": "fit-content",
  max: "max-content",
  min: "min-content",
  auto: "auto",
  xs: "20rem",
  sm: "24rem",
  md: "28rem",
  lg: "32rem",
  xl: "36rem",
  "2xl": "42rem",
  "3xl": "48rem",
};

const COLOR_TOKENS: Record<string, string> = {
  white: "var(--maroni-color-white)",
  black: "var(--maroni-color-black)",
  red: "var(--maroni-color-red)",
  "red.500": "var(--maroni-color-red)",
  "red.dark": "var(--maroni-color-red-dark)",
  blue: "var(--maroni-color-blue)",
  "blue.500": "var(--maroni-color-blue)",
  "blue.dark": "var(--maroni-color-blue-dark)",
  green: "var(--maroni-color-green)",
  "green.500": "var(--maroni-color-green)",
  "green.dark": "var(--maroni-color-green-dark)",
  orange: "var(--maroni-color-orange)",
  "gray.50": "var(--maroni-color-gray-50)",
  "gray.100": "var(--maroni-color-gray-100)",
  "gray.200": "var(--maroni-color-gray-200)",
  "gray.300": "var(--maroni-color-gray-300)",
  "gray.400": "var(--maroni-color-gray-400)",
  "gray.450": "var(--maroni-color-gray-450)",
  "gray.500": "var(--maroni-color-gray-500)",
  "gray.600": "var(--maroni-color-gray-600)",
  "gray.700": "var(--maroni-color-gray-700)",
  "gray.800": "var(--maroni-color-gray-800)",
  "gray.900": "var(--maroni-color-gray-900)",
  "text.dark": "var(--maroni-color-gray-400)",
  // Readable text that is quieter than body text, in every theme (see ui.module.css).
  "text.secondary": "var(--maroni-color-text-secondary)",
  // Status roles, readable in every theme and told apart by hue (see ui.module.css).
  warning: "var(--maroni-color-warning)",
  error: "var(--maroni-color-error)",
  success: "var(--maroni-color-success)",
};

const isResponsiveObject = (value: unknown): value is ResponsiveObject<unknown> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  BREAKPOINTS.some(([key]) => key in value);

/** Whether a prop's value differs by breakpoint: a responsive object or array. */
export const isResponsiveValue = (value: unknown): boolean =>
  Array.isArray(value) || isResponsiveObject(value);

/**
 * The value of a responsive prop at a breakpoint (an index in BREAKPOINTS, as useBreakpoint
 * gives it): the value of that breakpoint or of the nearest narrower one that has a value, and
 * undefined below the narrowest one given. An array lists values from `base` up; `null` in it
 * skips a breakpoint. A plain value holds at every breakpoint.
 */
export function resolveResponsive<T>(
  value: ResponsiveValue<T> | undefined,
  breakpoint: number
): T | undefined;
export function resolveResponsive(value: unknown, breakpoint: number): unknown;
export function resolveResponsive(value: unknown, breakpoint: number): unknown {
  if (Array.isArray(value)) {
    for (let index = Math.min(breakpoint, value.length - 1); index >= 0; index--) {
      const entry: unknown = value[index];
      if (entry !== null && entry !== undefined) {
        return entry;
      }
    }
    return undefined;
  }
  if (isResponsiveObject(value)) {
    for (let index = breakpoint; index >= 0; index--) {
      const key = BREAKPOINTS[index]?.[0];
      const entry: unknown = key === undefined ? undefined : value[key];
      if (entry !== null && entry !== undefined) {
        return entry;
      }
    }
    return undefined;
  }
  return value;
}

const resolveString = (value: unknown, breakpoint: number): string | undefined => {
  const raw = resolveResponsive(value, breakpoint);
  return typeof raw === "string" ? raw : undefined;
};

// What a background image can be set to instead of a picture.
const BACKGROUND_IMAGE_KEYWORDS = new Set([
  "none",
  "inherit",
  "initial",
  "revert",
  "revert-layer",
  "unset",
]);

/**
 * The CSS value of a `backgroundImage` style prop. The prop takes either CSS (`none`, a gradient,
 * a `url()`, or layers of them) or the address of a picture, such as an imported asset or a data
 * URL, which is wrapped in `url()`, as a picture's address alone means nothing to CSS.
 */
export const backgroundImageValue = (value: string): string => {
  const trimmed = value.trim();
  if (trimmed === "" || BACKGROUND_IMAGE_KEYWORDS.has(trimmed) || /^[a-z-]+\(/i.test(trimmed)) {
    return value;
  }
  const quoted = trimmed.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\a ");
  return `url("${quoted}")`;
};

const resolveNumber = (value: unknown, breakpoint: number): number | undefined => {
  const raw = resolveResponsive(value, breakpoint);
  return typeof raw === "number" ? raw : undefined;
};

const resolveStringOrNumber = (value: unknown, breakpoint: number): string | number | undefined => {
  const raw = resolveResponsive(value, breakpoint);
  return typeof raw === "string" || typeof raw === "number" ? raw : undefined;
};

const isPseudoStyleObject = (value: unknown): value is PseudoStyleProps =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isCSSPropertiesObject = (value: unknown): value is CSSProperties =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const resolveColor = (value: unknown, breakpoint: number): string | undefined => {
  const raw = resolveStringOrNumber(value, breakpoint);
  if (raw === undefined) {
    return undefined;
  }
  const str = String(raw);
  return COLOR_TOKENS[str] ?? str;
};

const NUMERIC_TOKEN_RE = /^-?\d+(\.\d+)?$/;

export const resolveSpace = (value: unknown, breakpoint: number): string | number | undefined => {
  const raw = resolveStringOrNumber(value, breakpoint);
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw === "number") {
    return raw === 0 ? 0 : `${raw * 4}px`;
  }
  if (raw === "full") {
    return "100%";
  }
  const trimmed = raw.trim();
  if (NUMERIC_TOKEN_RE.test(trimmed)) {
    const num = Number(trimmed);
    return num === 0 ? 0 : `${num * 4}px`;
  }
  return raw;
};

const resolveSize = (value: unknown, breakpoint: number): string | number | undefined => {
  const raw = resolveStringOrNumber(value, breakpoint);
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw === "number") {
    return raw === 0 ? 0 : `${raw * 4}px`;
  }
  if (SIZE_TOKENS[raw] !== undefined) {
    return SIZE_TOKENS[raw];
  }
  const trimmed = raw.trim();
  if (NUMERIC_TOKEN_RE.test(trimmed)) {
    const num = Number(trimmed);
    return num === 0 ? 0 : `${num * 4}px`;
  }
  return raw;
};

const resolveRadius = (value: unknown, breakpoint: number): string | number | undefined => {
  const raw = resolveStringOrNumber(value, breakpoint);
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw === "number") {
    return `${raw}px`;
  }
  return RADIUS_TOKENS[raw] ?? raw;
};

const resolveFontSize = (value: unknown, breakpoint: number): string | number | undefined => {
  const raw = resolveStringOrNumber(value, breakpoint);
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw === "number") {
    return `${raw}px`;
  }
  return FONT_SIZE_TOKENS[raw] ?? raw;
};

const STYLE_PROP_KEYS = new Set<string>([
  "width",
  "w",
  "minWidth",
  "minW",
  "maxWidth",
  "maxW",
  "height",
  "h",
  "minHeight",
  "minH",
  "maxHeight",
  "maxH",
  "boxSize",
  "display",
  "d",
  "overflow",
  "overflowX",
  "overflowY",
  "visibility",
  "verticalAlign",
  "boxSizing",
  "objectFit",
  "objectPosition",
  "aspectRatio",
  "textDecor",
  "gridRowGap",
  "gridColumnGap",
  "gridTemplateAreas",
  "_notLast",
  "_expanded",
  "_focusWithin",
  "_groupHover",
  "margin",
  "m",
  "marginTop",
  "mt",
  "marginRight",
  "mr",
  "marginBottom",
  "mb",
  "marginLeft",
  "ml",
  "marginX",
  "mx",
  "marginY",
  "my",
  "marginStart",
  "marginEnd",
  "padding",
  "p",
  "paddingTop",
  "pt",
  "paddingRight",
  "pr",
  "paddingBottom",
  "pb",
  "paddingLeft",
  "pl",
  "paddingX",
  "px",
  "paddingY",
  "py",
  "paddingStart",
  "paddingEnd",
  "alignItems",
  "align",
  "alignSelf",
  "alignContent",
  "justifyItems",
  "justifyContent",
  "justify",
  "justifySelf",
  "flex",
  "flexDirection",
  "flexDir",
  "direction",
  "flexWrap",
  "wrap",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "gap",
  "rowGap",
  "columnGap",
  "order",
  "gridGap",
  "gridRowGap",
  "gridColumnGap",
  "gridColumn",
  "gridRow",
  "gridAutoFlow",
  "gridAutoColumns",
  "gridAutoRows",
  "gridTemplateColumns",
  "gridTemplateRows",
  "gridTemplateAreas",
  "gridArea",
  "colSpan",
  "rowSpan",
  "colStart",
  "colEnd",
  "rowStart",
  "rowEnd",
  "position",
  "pos",
  "top",
  "right",
  "bottom",
  "left",
  "inset",
  "insetX",
  "insetY",
  "insetStart",
  "insetEnd",
  "zIndex",
  "z-index",
  "color",
  "background",
  "bg",
  "backgroundColor",
  "bgColor",
  "backgroundImage",
  "bgImage",
  "backgroundSize",
  "bgSize",
  "backgroundPosition",
  "bgPosition",
  "backgroundRepeat",
  "bgRepeat",
  "bgGradient",
  "fill",
  "stroke",
  "opacity",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "lineHeight",
  "letterSpacing",
  "textAlign",
  "fontStyle",
  "textTransform",
  "textDecoration",
  "textOverflow",
  "whiteSpace",
  "wordBreak",
  "overflowWrap",
  "noOfLines",
  "isTruncated",
  "border",
  "borderWidth",
  "borderStyle",
  "borderColor",
  "borderTop",
  "borderTopWidth",
  "borderTopColor",
  "borderRight",
  "borderRightWidth",
  "borderRightColor",
  "borderBottom",
  "borderBottomWidth",
  "borderBottomColor",
  "borderLeft",
  "borderLeftWidth",
  "borderLeftColor",
  "borderX",
  "borderY",
  "borderRadius",
  "rounded",
  "borderTopRadius",
  "borderBottomRadius",
  "borderLeftRadius",
  "borderRightRadius",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomLeftRadius",
  "borderBottomRightRadius",
  "boxShadow",
  "shadow",
  "outline",
  "cursor",
  "pointerEvents",
  "userSelect",
  "transform",
  "transformOrigin",
  "transition",
  "filter",
  "backdropFilter",
  "resize",
  "listStyleType",
  "listStylePosition",
  "_hover",
  "_focus",
  "_focusVisible",
  "_active",
  "_disabled",
  "_checked",
  "_invalid",
  "_placeholder",
  "_last",
  "_first",
  "_dark",
  "_selected",
  "_before",
  "_after",
  "sx",
  "css",
  "colorScheme",
]);

export type SplitStyleResult<T extends Record<string, unknown>> = {
  style: CSSProperties;
  dataAttrs: Record<string, string>;
  hasStyledClass: boolean;
  rest: T;
};

type CSSVarStyle = CSSProperties & Record<string, string | number | undefined>;

type SplitStyleOptions = { preserveSvgAttrs?: boolean };

/**
 * Splits style props from the other props and turns them into an inline style, with responsive
 * values taken at `breakpoint` (an index in BREAKPOINTS). Components use useStyleProps, which
 * passes the window's breakpoint and follows it.
 */
export const splitStyleProps = (
  props: Record<string, unknown>,
  breakpoint: number,
  options?: SplitStyleOptions
): SplitStyleResult<Record<string, unknown>> => {
  const style: CSSVarStyle = {};
  const dataAttrs: Record<string, string> = {};
  const rest: Record<string, unknown> = {};
  let hasStyledClass = false;

  const incomingStyle = isCSSPropertiesObject(props["style"]) ? props["style"] : undefined;

  for (const [key, rawValue] of Object.entries(props)) {
    if (key === "style") {
      continue;
    }
    if (options?.preserveSvgAttrs && (key === "fill" || key === "stroke")) {
      rest[key] = rawValue;
      continue;
    }
    if (!STYLE_PROP_KEYS.has(key)) {
      rest[key] = rawValue;
      continue;
    }
    if (rawValue === undefined) {
      continue;
    }

    switch (key) {
      case "width":
      case "w":
        style.width = resolveSize(rawValue, breakpoint);
        break;
      case "minWidth":
      case "minW":
        style.minWidth = resolveSize(rawValue, breakpoint);
        break;
      case "maxWidth":
      case "maxW":
        style.maxWidth = resolveSize(rawValue, breakpoint);
        break;
      case "height":
      case "h":
        style.height = resolveSize(rawValue, breakpoint);
        break;
      case "minHeight":
      case "minH":
        style.minHeight = resolveSize(rawValue, breakpoint);
        break;
      case "maxHeight":
      case "maxH":
        style.maxHeight = resolveSize(rawValue, breakpoint);
        break;
      case "boxSize": {
        const s = resolveSize(rawValue, breakpoint);
        style.width = s;
        style.height = s;
        break;
      }
      case "display":
      case "d": {
        const display = resolveString(rawValue, breakpoint);
        if (display !== undefined) {
          Reflect.set(style, "display", display);
        }
        break;
      }
      case "margin":
      case "m":
        style.margin = resolveSpace(rawValue, breakpoint);
        break;
      case "marginTop":
      case "mt":
        style.marginTop = resolveSpace(rawValue, breakpoint);
        break;
      case "marginRight":
      case "mr":
      case "marginEnd":
        style.marginRight = resolveSpace(rawValue, breakpoint);
        break;
      case "marginBottom":
      case "mb":
        style.marginBottom = resolveSpace(rawValue, breakpoint);
        break;
      case "marginLeft":
      case "ml":
      case "marginStart":
        style.marginLeft = resolveSpace(rawValue, breakpoint);
        break;
      case "marginX":
      case "mx": {
        const v = resolveSpace(rawValue, breakpoint);
        style.marginLeft = v;
        style.marginRight = v;
        break;
      }
      case "marginY":
      case "my": {
        const v = resolveSpace(rawValue, breakpoint);
        style.marginTop = v;
        style.marginBottom = v;
        break;
      }
      case "padding":
      case "p":
        style.padding = resolveSpace(rawValue, breakpoint);
        break;
      case "paddingTop":
      case "pt":
        style.paddingTop = resolveSpace(rawValue, breakpoint);
        break;
      case "paddingRight":
      case "pr":
      case "paddingEnd":
        style.paddingRight = resolveSpace(rawValue, breakpoint);
        break;
      case "paddingBottom":
      case "pb":
        style.paddingBottom = resolveSpace(rawValue, breakpoint);
        break;
      case "paddingLeft":
      case "pl":
      case "paddingStart":
        style.paddingLeft = resolveSpace(rawValue, breakpoint);
        break;
      case "paddingX":
      case "px": {
        const v = resolveSpace(rawValue, breakpoint);
        style.paddingLeft = v;
        style.paddingRight = v;
        break;
      }
      case "paddingY":
      case "py": {
        const v = resolveSpace(rawValue, breakpoint);
        style.paddingTop = v;
        style.paddingBottom = v;
        break;
      }
      case "alignItems":
      case "align": {
        const alignItems = resolveString(rawValue, breakpoint);
        if (alignItems !== undefined) {
          Reflect.set(style, "alignItems", alignItems);
        }
        break;
      }
      case "justifyContent":
      case "justify": {
        const justifyContent = resolveString(rawValue, breakpoint);
        if (justifyContent !== undefined) {
          Reflect.set(style, "justifyContent", justifyContent);
        }
        break;
      }
      case "flexDirection":
      case "flexDir":
      case "direction": {
        const flexDirection = resolveString(rawValue, breakpoint);
        if (flexDirection !== undefined) {
          Reflect.set(style, "flexDirection", flexDirection);
        }
        break;
      }
      case "flexWrap":
      case "wrap": {
        const flexWrap = resolveString(rawValue, breakpoint);
        if (flexWrap !== undefined) {
          Reflect.set(style, "flexWrap", flexWrap);
        }
        break;
      }
      case "gap":
      case "gridGap":
        style.gap = resolveSpace(rawValue, breakpoint);
        break;
      case "rowGap":
      case "gridRowGap":
        style.rowGap = resolveSpace(rawValue, breakpoint);
        break;
      case "columnGap":
      case "gridColumnGap":
        style.columnGap = resolveSpace(rawValue, breakpoint);
        break;
      case "colSpan": {
        const n = resolveNumber(rawValue, breakpoint);
        if (n !== undefined) {
          style.gridColumn = `span ${n} / span ${n}`;
        }
        break;
      }
      case "rowSpan": {
        const n = resolveNumber(rawValue, breakpoint);
        if (n !== undefined) {
          style.gridRow = `span ${n} / span ${n}`;
        }
        break;
      }
      case "colStart":
        style.gridColumnStart = resolveNumber(rawValue, breakpoint);
        break;
      case "colEnd":
        style.gridColumnEnd = resolveNumber(rawValue, breakpoint);
        break;
      case "rowStart":
        style.gridRowStart = resolveNumber(rawValue, breakpoint);
        break;
      case "rowEnd":
        style.gridRowEnd = resolveNumber(rawValue, breakpoint);
        break;
      case "position":
      case "pos": {
        const position = resolveString(rawValue, breakpoint);
        if (position !== undefined) {
          Reflect.set(style, "position", position);
        }
        break;
      }
      case "top":
        style.top = resolveSpace(rawValue, breakpoint);
        break;
      case "right":
      case "insetEnd":
        style.right = resolveSpace(rawValue, breakpoint);
        break;
      case "bottom":
        style.bottom = resolveSpace(rawValue, breakpoint);
        break;
      case "left":
      case "insetStart":
        style.left = resolveSpace(rawValue, breakpoint);
        break;
      case "inset":
        style.inset = resolveSpace(rawValue, breakpoint);
        break;
      case "insetX": {
        const v = resolveSpace(rawValue, breakpoint);
        style.left = v;
        style.right = v;
        break;
      }
      case "insetY": {
        const v = resolveSpace(rawValue, breakpoint);
        style.top = v;
        style.bottom = v;
        break;
      }
      case "color":
        style.color = resolveColor(rawValue, breakpoint);
        break;
      case "background":
      case "bg":
      case "bgGradient":
        style.background = resolveColor(rawValue, breakpoint);
        break;
      case "backgroundColor":
      case "bgColor":
        style.backgroundColor = resolveColor(rawValue, breakpoint);
        break;
      case "backgroundImage":
      case "bgImage": {
        const image = resolveString(rawValue, breakpoint);
        style.backgroundImage = image === undefined ? undefined : backgroundImageValue(image);
        break;
      }
      case "backgroundSize":
      case "bgSize":
        style.backgroundSize = resolveString(rawValue, breakpoint);
        break;
      case "backgroundPosition":
      case "bgPosition":
        style.backgroundPosition = resolveString(rawValue, breakpoint);
        break;
      case "backgroundRepeat":
      case "bgRepeat":
        style.backgroundRepeat = resolveString(rawValue, breakpoint);
        break;
      case "fill":
        style.fill = resolveColor(rawValue, breakpoint);
        break;
      case "stroke":
        style.stroke = resolveColor(rawValue, breakpoint);
        break;
      case "fontSize":
        style.fontSize = resolveFontSize(rawValue, breakpoint);
        break;
      case "noOfLines": {
        const n = resolveNumber(rawValue, breakpoint);
        if (n !== undefined) {
          style.overflow = "hidden";
          style.textOverflow = "ellipsis";
          style.display = "-webkit-box";
          Reflect.set(style, "WebkitBoxOrient", "vertical");
          style.WebkitLineClamp = n;
        }
        break;
      }
      case "isTruncated":
        if (rawValue === true) {
          style.overflow = "hidden";
          style.textOverflow = "ellipsis";
          style.whiteSpace = "nowrap";
        }
        break;
      case "borderColor":
        style.borderColor = resolveColor(rawValue, breakpoint);
        break;
      case "borderTopColor":
        style.borderTopColor = resolveColor(rawValue, breakpoint);
        break;
      case "borderRightColor":
        style.borderRightColor = resolveColor(rawValue, breakpoint);
        break;
      case "borderBottomColor":
        style.borderBottomColor = resolveColor(rawValue, breakpoint);
        break;
      case "borderLeftColor":
        style.borderLeftColor = resolveColor(rawValue, breakpoint);
        break;
      case "borderX": {
        const v = resolveStringOrNumber(rawValue, breakpoint);
        style.borderLeft = v;
        style.borderRight = v;
        break;
      }
      case "borderY": {
        const v = resolveStringOrNumber(rawValue, breakpoint);
        style.borderTop = v;
        style.borderBottom = v;
        break;
      }
      case "borderRadius":
      case "rounded":
        style.borderRadius = resolveRadius(rawValue, breakpoint);
        break;
      case "borderTopRadius": {
        const v = resolveRadius(rawValue, breakpoint);
        style.borderTopLeftRadius = v;
        style.borderTopRightRadius = v;
        break;
      }
      case "borderBottomRadius": {
        const v = resolveRadius(rawValue, breakpoint);
        style.borderBottomLeftRadius = v;
        style.borderBottomRightRadius = v;
        break;
      }
      case "borderLeftRadius": {
        const v = resolveRadius(rawValue, breakpoint);
        style.borderTopLeftRadius = v;
        style.borderBottomLeftRadius = v;
        break;
      }
      case "borderRightRadius": {
        const v = resolveRadius(rawValue, breakpoint);
        style.borderTopRightRadius = v;
        style.borderBottomRightRadius = v;
        break;
      }
      case "borderTopLeftRadius":
        style.borderTopLeftRadius = resolveRadius(rawValue, breakpoint);
        break;
      case "borderTopRightRadius":
        style.borderTopRightRadius = resolveRadius(rawValue, breakpoint);
        break;
      case "borderBottomLeftRadius":
        style.borderBottomLeftRadius = resolveRadius(rawValue, breakpoint);
        break;
      case "borderBottomRightRadius":
        style.borderBottomRightRadius = resolveRadius(rawValue, breakpoint);
        break;
      case "boxShadow":
      case "shadow":
        style.boxShadow = resolveString(rawValue, breakpoint);
        break;
      case "_hover": {
        if (!isPseudoStyleObject(rawValue)) {
          break;
        }
        const h = rawValue;
        const hoverBg = resolveColor(
          h.bg ?? h.background ?? h.backgroundColor ?? h.bgColor,
          breakpoint
        );
        if (hoverBg !== undefined) {
          style["--u-hover-bg"] = hoverBg;
          dataAttrs["data-has-hover-bg"] = "true";
          hasStyledClass = true;
        }
        const hoverColor = resolveColor(h.color, breakpoint);
        if (hoverColor !== undefined) {
          style["--u-hover-color"] = hoverColor;
          dataAttrs["data-has-hover-color"] = "true";
          hasStyledClass = true;
        }
        const hoverBorder = resolveColor(h.borderColor, breakpoint);
        if (hoverBorder !== undefined) {
          style["--u-hover-border"] = hoverBorder;
          dataAttrs["data-has-hover-border"] = "true";
          hasStyledClass = true;
        }
        if (h.opacity !== undefined) {
          style["--u-hover-opacity"] = String(resolveResponsive(h.opacity, breakpoint));
          dataAttrs["data-has-hover-opacity"] = "true";
          hasStyledClass = true;
        }
        if (h.textDecoration !== undefined) {
          style["--u-hover-decoration"] = String(resolveResponsive(h.textDecoration, breakpoint));
          dataAttrs["data-has-hover-decoration"] = "true";
          hasStyledClass = true;
        }
        const hoverStroke = resolveColor(h.stroke, breakpoint);
        if (hoverStroke !== undefined) {
          style["--u-hover-stroke"] = hoverStroke;
          dataAttrs["data-has-hover-stroke"] = "true";
          hasStyledClass = true;
        }
        break;
      }
      case "_focus":
      case "_focusVisible": {
        if (!isPseudoStyleObject(rawValue)) {
          break;
        }
        const focusBorder = resolveColor(rawValue.borderColor, breakpoint);
        if (focusBorder !== undefined) {
          style["--u-focus-border"] = focusBorder;
          dataAttrs["data-has-focus-border"] = "true";
          hasStyledClass = true;
        }
        break;
      }
      case "_active": {
        if (!isPseudoStyleObject(rawValue)) {
          break;
        }
        const activeBg = resolveColor(
          rawValue.bg ?? rawValue.background ?? rawValue.backgroundColor,
          breakpoint
        );
        if (activeBg !== undefined) {
          style["--u-active-bg"] = activeBg;
          dataAttrs["data-has-active-bg"] = "true";
          hasStyledClass = true;
        }
        break;
      }
      case "_disabled":
      case "_checked":
      case "_invalid":
      case "_placeholder":
      case "_last":
      case "_first":
      case "_dark":
      case "_selected":
      case "_before":
      case "_after":
      case "sx":
      case "css":
      case "colorScheme":
        // Handled via static CSS Module rules rather than runtime CSS-in-JS
        break;
      case "z-index": {
        const zIndex = resolveStringOrNumber(rawValue, breakpoint);
        if (zIndex !== undefined) {
          Reflect.set(style, "zIndex", zIndex);
        }
        break;
      }
      default: {
        const resolved = resolveStringOrNumber(rawValue, breakpoint);
        if (resolved !== undefined) {
          style[key] = resolved;
        }
        break;
      }
    }
  }

  const mergedStyle = incomingStyle ? { ...style, ...incomingStyle } : style;

  return {
    style: mergedStyle,
    dataAttrs,
    hasStyledClass,
    rest,
  };
};

const hasResponsiveStyleProp = (props: Record<string, unknown>): boolean =>
  Object.entries(props).some(
    ([key, value]) =>
      STYLE_PROP_KEYS.has(key) &&
      (isResponsiveValue(value) ||
        (key.startsWith("_") &&
          isPseudoStyleObject(value) &&
          Object.values(value).some(isResponsiveValue)))
  );

/**
 * splitStyleProps at the window's breakpoint, which is also returned for the component's own
 * responsive props, such as a size or a spacing: list those in `responsive`. Only a component
 * with a responsive value follows the window, and it re-renders only when the window crosses a
 * breakpoint.
 */
export const useStyleProps = (
  props: Record<string, unknown>,
  options?: SplitStyleOptions & { responsive?: readonly unknown[] }
): SplitStyleResult<Record<string, unknown>> & { breakpoint: number } => {
  const breakpoint = useBreakpoint(
    hasResponsiveStyleProp(props) || (options?.responsive?.some(isResponsiveValue) ?? false)
  );
  return {
    ...splitStyleProps(props, breakpoint, options),
    breakpoint,
  };
};

export const cx = (...classes: (string | false | null | undefined)[]): string =>
  classes.filter(Boolean).join(" ");

export const withStyledClass = (
  baseClass: string,
  hasStyled: boolean,
  className?: string
): string => cx(baseClass, hasStyled && styles["styled"], className);

export type AsProp = keyof React.JSX.IntrinsicElements | React.ElementType;

export type WithChildren = {
  children?: ReactNode;
};

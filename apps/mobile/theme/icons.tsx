import { type ReactNode } from "react";
import Svg, { Circle, Line, Path, Polyline } from "react-native-svg";

import { colors } from "./tokens";

export type IconProps = {
  color?: string;
  size?: number;
  strokeWidth?: number;
  testID?: string;
};

const DEFAULT_SIZE = 24;
const DEFAULT_STROKE_WIDTH = 2;

const SvgIcon = ({
  color = colors.textPrimary,
  size = DEFAULT_SIZE,
  strokeWidth = DEFAULT_STROKE_WIDTH,
  testID,
  children,
}: IconProps & { children: ReactNode }) => (
  <Svg
    fill="none"
    height={size}
    stroke={color}
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={strokeWidth}
    {...(testID !== undefined ? { testID } : {})}
    viewBox="0 0 24 24"
    width={size}
  >
    {children}
  </Svg>
);

export const ArrowDown = (props: IconProps) => (
  <SvgIcon {...props}>
    <Path d="M12 5v14" />
    <Path d="m19 12-7 7-7-7" />
  </SvgIcon>
);

export const ArrowLeft = (props: IconProps) => (
  <SvgIcon {...props}>
    <Path d="m12 19-7-7 7-7" />
    <Path d="M19 12H5" />
  </SvgIcon>
);

export const ArrowLeftCircle = (props: IconProps) => (
  <SvgIcon {...props}>
    <Circle cx="12" cy="12" r="10" />
    <Path d="M16 12H8" />
    <Path d="m12 8-4 4 4 4" />
  </SvgIcon>
);

export const ArrowUpRight = (props: IconProps) => (
  <SvgIcon {...props}>
    <Path d="M7 7h10v10" />
    <Path d="M7 17 17 7" />
  </SvgIcon>
);

export const Check = (props: IconProps) => (
  <SvgIcon {...props}>
    <Path d="M20 6 9 17l-5-5" />
  </SvgIcon>
);

export const ClipboardPaste = (props: IconProps) => (
  <SvgIcon {...props}>
    <Path d="M15 2H9a1 1 0 0 0-1 1v2c0 .6.4 1 1 1h6c.6 0 1-.4 1-1V3c0-.6-.4-1-1-1Z" />
    <Path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2M16 4h2a2 2 0 0 1 2 2v2M11 14h10" />
    <Path d="m17 10 4 4-4 4" />
  </SvgIcon>
);

export const Compass = (props: IconProps) => (
  <SvgIcon {...props}>
    <Circle cx="12" cy="12" r="10" />
    <Path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" />
  </SvgIcon>
);

export const ExternalLink = (props: IconProps) => (
  <SvgIcon {...props}>
    <Path d="M15 3h6v6" />
    <Path d="M10 14 21 3" />
    <Path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
  </SvgIcon>
);

export const Repeat = (props: IconProps) => (
  <SvgIcon {...props}>
    <Polyline points="17 2 21 6 17 10" />
    <Path d="M3 11v-1a4 4 0 0 1 4-4h14" />
    <Polyline points="7 22 3 18 7 14" />
    <Path d="M21 13v1a4 4 0 0 1-4 4H3" />
  </SvgIcon>
);

export const Trash2 = (props: IconProps) => (
  <SvgIcon {...props}>
    <Path d="M3 6h18" />
    <Path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <Path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    <Line x1="10" x2="10" y1="11" y2="17" />
    <Line x1="14" x2="14" y1="11" y2="17" />
  </SvgIcon>
);

export const Wallet = (props: IconProps) => (
  <SvgIcon {...props}>
    <Path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
    <Path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
  </SvgIcon>
);

export const X = (props: IconProps) => (
  <SvgIcon {...props}>
    <Path d="M18 6 6 18" />
    <Path d="m6 6 12 12" />
  </SvgIcon>
);

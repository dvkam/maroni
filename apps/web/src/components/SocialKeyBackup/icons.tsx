import { type SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

const Stroke = ({ size = 18, children, ...props }: IconProps) => (
  <svg
    width={size}
    height={size}
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="2"
    viewBox="0 0 24 24"
    {...props}
  >
    {children}
  </svg>
);

const SHIELD = "M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z";

export const ShieldCheckIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d={SHIELD} />
    <path d="M9 12l2 2 4-4" />
  </Stroke>
);

export const ShieldAlertIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d={SHIELD} />
    <path d="M12 9v4M12 16.5v.1" />
  </Stroke>
);

export const UserIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
  </Stroke>
);

export const KeyIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="8" cy="14" r="4" />
    <path d="M11 11l8-8M16 6l2 2M14 8l2 2" />
  </Stroke>
);

export const EyeIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Stroke>
);

export const EyeOffIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.6 3.6M6.4 6.4C3.6 8.2 2 12 2 12s3.5 7 10 7c1.9 0 3.5-.6 4.9-1.4" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
  </Stroke>
);

export const CopyIcon = (props: IconProps) => (
  <Stroke {...props}>
    <rect height="11" rx="2.5" width="11" x="9" y="9" />
    <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
  </Stroke>
);

export const UnlinkIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 4 8M8 12h3M3 3l18 18" />
  </Stroke>
);

export const CheckIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Stroke>
);

export const AlertIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5v.1" />
  </Stroke>
);

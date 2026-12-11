import { type ElementType, type SVGProps, forwardRef } from "react";

import styles from "./styles/ui.module.css";
import { type StyleProps, splitStyleProps, withStyledClass } from "./styleProps";

export type IconProps = Omit<
  SVGProps<SVGSVGElement>,
  "color" | "display" | "overflow" | "opacity" | "cursor" | "fill" | "stroke" | "width" | "height"
> &
  StyleProps & {
    as?: ElementType;
    idp?: unknown;
    props?: unknown;
  };

export const Icon = forwardRef<SVGSVGElement, IconProps>(function Icon(
  { as: AsComponent, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props, {
    preserveSvgAttrs: true,
  });
  const resolvedClassName = withStyledClass(styles["icon"] ?? "", hasStyledClass, className);

  if (AsComponent !== undefined) {
    return (
      <AsComponent ref={ref} className={resolvedClassName} style={style} {...dataAttrs} {...rest} />
    );
  }

  return (
    <svg ref={ref} className={resolvedClassName} style={style} {...dataAttrs} {...rest}>
      {children}
    </svg>
  );
});

export const WarningIcon = forwardRef<SVGSVGElement, IconProps>(function WarningIcon(props, ref) {
  return (
    <Icon ref={ref} fill="currentColor" viewBox="0 0 24 24" {...props}>
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
    </Icon>
  );
});

export const ChevronDownIcon = forwardRef<SVGSVGElement, IconProps>(
  function ChevronDownIcon(props, ref) {
    return (
      <Icon ref={ref} fill="currentColor" viewBox="0 0 24 24" {...props}>
        <path d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z" />
      </Icon>
    );
  }
);

export const ExternalLinkIcon = forwardRef<SVGSVGElement, IconProps>(
  function ExternalLinkIcon(props, ref) {
    return (
      <Icon
        ref={ref}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        viewBox="0 0 24 24"
        {...props}
      >
        <path
          d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline points="15 3 21 3 21 9" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="10" x2="21" y1="14" y2="3" strokeLinecap="round" strokeLinejoin="round" />
      </Icon>
    );
  }
);

export const ArrowBackIcon = forwardRef<SVGSVGElement, IconProps>(
  function ArrowBackIcon(props, ref) {
    return (
      <Icon ref={ref} fill="currentColor" viewBox="0 0 24 24" {...props}>
        <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
      </Icon>
    );
  }
);

export const SearchIcon = forwardRef<SVGSVGElement, IconProps>(function SearchIcon(props, ref) {
  return (
    <Icon
      ref={ref}
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
      {...props}
    >
      <circle cx="11" cy="11" r="7" />
      <line x1="16.5" x2="21" y1="16.5" y2="21" />
    </Icon>
  );
});

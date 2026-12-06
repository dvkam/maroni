import { Avatar as BaseAvatar } from "@base-ui/react/avatar";
import { Separator as BaseSeparator } from "@base-ui/react/separator";
import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ComponentType,
  type ElementType,
  type HTMLAttributes,
  type ImgHTMLAttributes,
  type InputHTMLAttributes,
  type LabelHTMLAttributes,
  type OlHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TableHTMLAttributes,
  type TdHTMLAttributes,
  type TextareaHTMLAttributes,
  type ThHTMLAttributes,
  createContext,
  forwardRef,
  useContext,
  useId,
} from "react";

import { Icon, type IconProps } from "./Icons";
import styles from "./styles/ui.module.css";
import {
  type ResponsiveValue,
  type StyleProps,
  type ThemingProps,
  cx,
  resolveResponsive,
  resolveSpace,
  splitStyleProps,
  withStyledClass,
} from "./styleProps";

// ============================================================================
// FormControl Context (connects FormLabel, Input, FormErrorMessage)
// ============================================================================

type FormControlContextValue = {
  id?: string | undefined;
  isInvalid?: boolean | undefined;
  isDisabled?: boolean | undefined;
  isRequired?: boolean | undefined;
  isReadOnly?: boolean | undefined;
};

const FormControlContext = createContext<FormControlContextValue>({});

// ============================================================================
// Box & Layout Primitives
// ============================================================================

export type BoxProps = Omit<HTMLAttributes<HTMLElement>, "color"> &
  StyleProps & {
    as?: ElementType;
    href?: string;
    target?: string;
    rel?: string;
    type?: string;
    disabled?: boolean;
    htmlFor?: string;
    name?: string;
    placeholder?: string;
    src?: string;
    alt?: string;
  };

export const Box = forwardRef<HTMLElement, BoxProps>(function Box(
  { as: Component = "div", className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["box"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export type FlexProps = BoxProps;

export const Flex = forwardRef<HTMLElement, FlexProps>(function Flex(
  { as: Component = "div", className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["flex"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export const Center = forwardRef<HTMLElement, BoxProps>(function Center(
  { as: Component = "div", className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["center"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export type StackProps = BoxProps & {
  spacing?: ResponsiveValue<string | number>;
  divider?: ReactElement;
  shouldWrapChildren?: boolean;
};

export const VStack = forwardRef<HTMLElement, StackProps>(function VStack(
  {
    as: Component = "div",
    spacing = "8px",
    divider: _divider,
    shouldWrapChildren: _wrap,
    className,
    children,
    ...props
  },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const gap = style.gap ?? resolveSpace(spacing);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["vstack"] ?? "", hasStyledClass, className)}
      style={{ gap, ...style }}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export const HStack = forwardRef<HTMLElement, StackProps>(function HStack(
  {
    as: Component = "div",
    spacing = "8px",
    divider: _divider,
    shouldWrapChildren: _wrap,
    className,
    children,
    ...props
  },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const gap = style.gap ?? resolveSpace(spacing);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["hstack"] ?? "", hasStyledClass, className)}
      style={{ gap, ...style }}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export const Stack = forwardRef<HTMLElement, StackProps>(function Stack(
  {
    as: Component = "div",
    spacing = "8px",
    divider: _divider,
    shouldWrapChildren: _wrap,
    className,
    children,
    ...props
  },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const gap = style.gap ?? resolveSpace(spacing);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["stack"] ?? "", hasStyledClass, className)}
      style={{ gap, ...style }}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export type GridProps = BoxProps & {
  templateColumns?: ResponsiveValue<string>;
  templateRows?: ResponsiveValue<string>;
  templateAreas?: ResponsiveValue<string>;
  autoFlow?: ResponsiveValue<string>;
  autoColumns?: ResponsiveValue<string>;
  autoRows?: ResponsiveValue<string>;
};

export const Grid = forwardRef<HTMLElement, GridProps>(function Grid(
  {
    as: Component = "div",
    templateColumns,
    templateRows,
    templateAreas,
    autoFlow,
    autoColumns,
    autoRows,
    className,
    children,
    ...props
  },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const gridStyle = {
    ...(templateColumns ? { gridTemplateColumns: resolveResponsive(templateColumns) } : {}),
    ...(templateRows ? { gridTemplateRows: resolveResponsive(templateRows) } : {}),
    ...(templateAreas ? { gridTemplateAreas: resolveResponsive(templateAreas) } : {}),
    ...(autoFlow ? { gridAutoFlow: resolveResponsive(autoFlow) } : {}),
    ...(autoColumns ? { gridAutoColumns: resolveResponsive(autoColumns) } : {}),
    ...(autoRows ? { gridAutoRows: resolveResponsive(autoRows) } : {}),
    ...style,
  };
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["grid"] ?? "", hasStyledClass, className)}
      style={gridStyle}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export type GridItemProps = BoxProps;

export const GridItem = forwardRef<HTMLElement, GridItemProps>(function GridItem(
  { as: Component = "div", className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["box"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export type SimpleGridProps = BoxProps & {
  columns?: ResponsiveValue<number>;
  spacing?: ResponsiveValue<string | number>;
  spacingX?: ResponsiveValue<string | number>;
  spacingY?: ResponsiveValue<string | number>;
  minChildWidth?: ResponsiveValue<string | number>;
};

export const SimpleGrid = forwardRef<HTMLElement, SimpleGridProps>(function SimpleGrid(
  {
    as: Component = "div",
    columns,
    spacing,
    spacingX,
    spacingY,
    minChildWidth,
    className,
    children,
    ...props
  },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const cols = resolveResponsive(columns);
  const minW = resolveSpace(minChildWidth);
  const gridTemplateColumns = minW
    ? `repeat(auto-fit, minmax(${minW}, 1fr))`
    : cols
      ? `repeat(${cols}, minmax(0, 1fr))`
      : undefined;

  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["grid"] ?? "", hasStyledClass, className)}
      style={{
        ...(gridTemplateColumns ? { gridTemplateColumns } : {}),
        ...(spacing !== undefined ? { gap: resolveSpace(spacing) } : {}),
        ...(spacingX !== undefined ? { columnGap: resolveSpace(spacingX) } : {}),
        ...(spacingY !== undefined ? { rowGap: resolveSpace(spacingY) } : {}),
        ...style,
      }}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export type WrapProps = BoxProps & {
  spacing?: ResponsiveValue<string | number>;
  spacingX?: ResponsiveValue<string | number>;
  spacingY?: ResponsiveValue<string | number>;
};

export const Wrap = forwardRef<HTMLElement, WrapProps>(function Wrap(
  { as: Component = "div", spacing, spacingX, spacingY, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["wrap"] ?? "", hasStyledClass, className)}
      style={{
        ...(spacing !== undefined ? { gap: resolveSpace(spacing) } : {}),
        ...(spacingX !== undefined ? { columnGap: resolveSpace(spacingX) } : {}),
        ...(spacingY !== undefined ? { rowGap: resolveSpace(spacingY) } : {}),
        ...style,
      }}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export const WrapItem = forwardRef<HTMLElement, BoxProps>(function WrapItem(
  { as: Component = "div", className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["wrapItem"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export type SquareProps = BoxProps & {
  size?: ResponsiveValue<string | number>;
  centerContent?: boolean;
};

export const Square = forwardRef<HTMLElement, SquareProps>(function Square(
  { as: Component = "div", size, centerContent: _center, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const dim = size !== undefined ? resolveSpace(size) : undefined;
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["square"] ?? "", hasStyledClass, className)}
      style={{ ...(dim !== undefined ? { width: dim, height: dim } : {}), ...style }}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export const Circle = forwardRef<HTMLElement, SquareProps>(function Circle(
  { as: Component = "div", size, centerContent: _center, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const dim = size !== undefined ? resolveSpace(size) : undefined;
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["circle"] ?? "", hasStyledClass, className)}
      style={{ ...(dim !== undefined ? { width: dim, height: dim } : {}), ...style }}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export type AspectRatioProps = BoxProps & {
  ratio?: number;
};

export const AspectRatio = forwardRef<HTMLElement, AspectRatioProps>(function AspectRatio(
  { as: Component = "div", ratio = 4 / 3, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["aspectRatio"] ?? "", hasStyledClass, className)}
      style={{ aspectRatio: String(ratio), ...style }}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

// ============================================================================
// Typography
// ============================================================================

export type TextProps = Omit<HTMLAttributes<HTMLElement>, "color"> &
  StyleProps &
  ThemingProps & {
    as?: ElementType;
  };

export const Text = forwardRef<HTMLElement, TextProps>(function Text(
  { as: Component = "p", size, variant: _variant, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const resolvedSize = resolveResponsive(size);
  return (
    <Component
      ref={ref}
      className={withStyledClass(
        cx(styles["text"], resolvedSize && styles[`size_${resolvedSize}`]),
        hasStyledClass,
        className
      )}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export type HeadingProps = Omit<HTMLAttributes<HTMLHeadingElement>, "color"> &
  StyleProps &
  ThemingProps & {
    as?: ElementType;
  };

export const Heading = forwardRef<HTMLHeadingElement, HeadingProps>(function Heading(
  { as: Component = "h2", size = "xl", variant: _variant, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const resolvedSize = resolveResponsive(size);
  return (
    <Component
      ref={ref}
      className={withStyledClass(
        cx(styles["heading"], resolvedSize && styles[`size_${resolvedSize}`]),
        hasStyledClass,
        className
      )}
      style={style}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

// ============================================================================
// Buttons
// ============================================================================

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "color"> &
  StyleProps &
  ThemingProps & {
    as?: ElementType;
    isDisabled?: boolean;
    isLoading?: boolean;
    isActive?: boolean;
    loadingText?: ReactNode;
    leftIcon?: ReactElement;
    rightIcon?: ReactElement;
    iconSpacing?: ResponsiveValue<string | number>;
    spinnerPlacement?: "start" | "end";
    href?: string | undefined;
    target?: string | undefined;
    rel?: string | undefined;
    isExternal?: boolean | undefined;
    download?: string | boolean | undefined;
    to?: string | undefined;
  };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    as: Component = "button",
    variant,
    size = "lg",
    isDisabled,
    disabled,
    isLoading,
    isActive,
    loadingText,
    leftIcon,
    rightIcon,
    iconSpacing: _iconSpacing,
    spinnerPlacement: _spinnerPlacement,
    type,
    className,
    children,
    ...props
  },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const resolvedSize = resolveResponsive(size);
  const isButtonDisabled = Boolean(isDisabled ?? disabled ?? isLoading);
  const effectiveType = Component === "button" ? (type ?? "button") : type;

  return (
    <Component
      ref={ref}
      className={withStyledClass(
        cx(
          styles["button"],
          resolvedSize && styles[`buttonSize_${resolvedSize}`],
          variant && styles[`buttonVariant_${variant}`]
        ),
        hasStyledClass,
        className
      )}
      data-active={isActive ? "" : undefined}
      data-loading={isLoading ? "" : undefined}
      disabled={isButtonDisabled || undefined}
      aria-disabled={isButtonDisabled || undefined}
      style={style}
      type={effectiveType}
      {...dataAttrs}
      {...rest}
    >
      {isLoading ? (
        <>
          <Spinner size="sm" />
          {loadingText ?? children}
        </>
      ) : (
        <>
          {leftIcon}
          {children}
          {rightIcon}
        </>
      )}
    </Component>
  );
});

export type IconButtonProps = Omit<ButtonProps, "leftIcon" | "rightIcon"> & {
  "aria-label": string;
  icon?: ReactElement;
  isRound?: boolean;
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, isRound, children, borderRadius, ...props },
  ref
) {
  return (
    <Button
      ref={ref}
      {...(isRound ? { borderRadius: "full" } : borderRadius !== undefined ? { borderRadius } : {})}
      {...props}
    >
      {icon ?? children}
    </Button>
  );
});

export type CloseButtonProps = Omit<ButtonProps, "leftIcon" | "rightIcon">;

export const CloseButton = forwardRef<HTMLButtonElement, CloseButtonProps>(function CloseButton(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <button
      ref={ref}
      aria-label="Close"
      className={withStyledClass(styles["closeButton"] ?? "", hasStyledClass, className)}
      style={style}
      type="button"
      {...dataAttrs}
      {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}
    >
      {children ?? (
        <svg
          fill="none"
          height="14"
          stroke="currentColor"
          strokeWidth="2"
          viewBox="0 0 14 14"
          width="14"
        >
          <path d="M1 1l12 12M13 1L1 13" strokeLinecap="round" />
        </svg>
      )}
    </button>
  );
});

// ============================================================================
// Form Components
// ============================================================================

export type FormControlProps = BoxProps & {
  id?: string;
  isInvalid?: boolean;
  isDisabled?: boolean;
  isRequired?: boolean;
  isReadOnly?: boolean;
};

export const FormControl = forwardRef<HTMLDivElement, FormControlProps>(function FormControl(
  { id: idProp, isInvalid, isDisabled, isRequired, isReadOnly, className, children, ...props },
  ref
) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);

  return (
    <FormControlContext value={{ id, isInvalid, isDisabled, isRequired, isReadOnly }}>
      <div
        ref={ref}
        className={withStyledClass(styles["formControl"] ?? "", hasStyledClass, className)}
        data-invalid={isInvalid ? "" : undefined}
        role="group"
        style={style}
        {...dataAttrs}
        {...(rest as HTMLAttributes<HTMLDivElement>)}
      >
        {children}
      </div>
    </FormControlContext>
  );
});

export type FormLabelProps = Omit<LabelHTMLAttributes<HTMLLabelElement>, "color"> &
  StyleProps &
  ThemingProps;

export const FormLabel = forwardRef<HTMLLabelElement, FormLabelProps>(function FormLabel(
  { htmlFor, size, variant: _variant, className, children, ...props },
  ref
) {
  const ctx = useContext(FormControlContext);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const resolvedSize = resolveResponsive(size);

  return (
    <label
      ref={ref}
      className={withStyledClass(
        cx(styles["formLabel"], resolvedSize && styles[`size_${resolvedSize}`]),
        hasStyledClass,
        className
      )}
      htmlFor={htmlFor ?? ctx.id}
      style={style}
      {...dataAttrs}
      {...(rest as LabelHTMLAttributes<HTMLLabelElement>)}
    >
      {children}
    </label>
  );
});

export type FormErrorMessageProps = BoxProps;

export const FormErrorMessage = forwardRef<HTMLDivElement, FormErrorMessageProps>(
  function FormErrorMessage({ className, children, ...props }, ref) {
    const ctx = useContext(FormControlContext);
    if (ctx.isInvalid === false) {
      return null;
    }
    const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
    return (
      <div
        ref={ref}
        aria-live="polite"
        className={withStyledClass(styles["formErrorMessage"] ?? "", hasStyledClass, className)}
        style={style}
        {...dataAttrs}
        {...(rest as HTMLAttributes<HTMLDivElement>)}
      >
        {children}
      </div>
    );
  }
);

export type InputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "size" | "color" | "width" | "height" | "required"
> &
  StyleProps &
  ThemingProps & {
    isInvalid?: boolean;
    isDisabled?: boolean;
    isRequired?: boolean;
    isReadOnly?: boolean;
    errorBorderColor?: string;
    focusBorderColor?: string;
  };

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    variant,
    size: _size,
    isInvalid,
    isDisabled,
    isRequired,
    isReadOnly,
    disabled,
    readOnly,
    errorBorderColor: _errColor,
    focusBorderColor: _focusColor,
    className,
    ...props
  },
  ref
) {
  const ctx = useContext(FormControlContext);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const invalid = isInvalid ?? ctx.isInvalid;

  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={withStyledClass(
        cx(styles["input"], variant && styles[`inputVariant_${variant}`]),
        hasStyledClass,
        className
      )}
      disabled={isDisabled ?? disabled ?? ctx.isDisabled}
      id={id ?? ctx.id}
      readOnly={isReadOnly ?? readOnly ?? ctx.isReadOnly}
      required={isRequired ?? ctx.isRequired}
      style={style}
      {...dataAttrs}
      {...(rest as InputHTMLAttributes<HTMLInputElement>)}
    />
  );
});

export type InputGroupProps = BoxProps & ThemingProps;

export const InputGroup = forwardRef<HTMLDivElement, InputGroupProps>(function InputGroup(
  { size: _size, variant: _variant, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["inputGroup"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export const InputRightElement = forwardRef<HTMLDivElement, BoxProps>(function InputRightElement(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["inputRightElement"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export const InputLeftElement = forwardRef<HTMLDivElement, BoxProps>(function InputLeftElement(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["inputLeftElement"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export type TextareaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "color"> &
  StyleProps &
  ThemingProps & {
    isInvalid?: boolean;
    isDisabled?: boolean;
    isRequired?: boolean;
    isReadOnly?: boolean;
  };

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  {
    id,
    variant: _variant,
    size: _size,
    isInvalid,
    isDisabled,
    isRequired,
    isReadOnly,
    disabled,
    required,
    readOnly,
    className,
    ...props
  },
  ref
) {
  const ctx = useContext(FormControlContext);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const invalid = isInvalid ?? ctx.isInvalid;

  return (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={withStyledClass(styles["textarea"] ?? "", hasStyledClass, className)}
      disabled={isDisabled ?? disabled ?? ctx.isDisabled}
      id={id ?? ctx.id}
      readOnly={isReadOnly ?? readOnly ?? ctx.isReadOnly}
      required={isRequired ?? required ?? ctx.isRequired}
      style={style}
      {...dataAttrs}
      {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)}
    />
  );
});

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "size" | "color"> &
  StyleProps &
  ThemingProps & {
    placeholder?: string;
    icon?: ReactNode;
    isInvalid?: boolean;
    isDisabled?: boolean;
    isRequired?: boolean;
  };

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    id,
    placeholder,
    icon: _icon,
    variant: _variant,
    size: _size,
    isInvalid,
    isDisabled,
    isRequired,
    disabled,
    required,
    className,
    children,
    ...props
  },
  ref
) {
  const ctx = useContext(FormControlContext);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const invalid = isInvalid ?? ctx.isInvalid;

  return (
    <select
      ref={ref}
      aria-invalid={invalid || undefined}
      className={withStyledClass(styles["select"] ?? "", hasStyledClass, className)}
      disabled={isDisabled ?? disabled ?? ctx.isDisabled}
      id={id ?? ctx.id}
      required={isRequired ?? required ?? ctx.isRequired}
      style={style}
      {...dataAttrs}
      {...(rest as SelectHTMLAttributes<HTMLSelectElement>)}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {children}
    </select>
  );
});

// ============================================================================
// Divider, Image, Link, Card
// ============================================================================

export type DividerProps = BoxProps & {
  orientation?: "horizontal" | "vertical";
};

export const Divider = forwardRef<HTMLDivElement, DividerProps>(function Divider(
  { orientation = "horizontal", className, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <BaseSeparator
      ref={ref}
      className={withStyledClass(
        cx(orientation === "vertical" ? styles["dividerVertical"] : styles["divider"]),
        hasStyledClass,
        className
      )}
      orientation={orientation}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    />
  );
});

export type ImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "width" | "height"> &
  StyleProps & {
    fallbackSrc?: string | undefined;
    fallback?: ReactElement;
    boxSize?: ResponsiveValue<string | number>;
    fit?: ResponsiveValue<React.CSSProperties["objectFit"]>;
  };

export const Image = forwardRef<HTMLImageElement, ImageProps>(function Image(
  { fallbackSrc: _fallbackSrc, fallback: _fallback, fit, className, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps({
    ...(fit ? { objectFit: fit } : {}),
    ...props,
  });
  return (
    <img
      ref={ref}
      className={withStyledClass("", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as ImgHTMLAttributes<HTMLImageElement>)}
    />
  );
});

export type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "color"> &
  StyleProps &
  ThemingProps & {
    as?: ElementType;
    isExternal?: boolean;
    to?: string;
  };

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { as: Component = "a", isExternal, variant, size: _size, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <Component
      ref={ref}
      className={withStyledClass(
        cx(styles["link"], variant && styles[`buttonVariant_${variant}`]),
        hasStyledClass,
        className
      )}
      rel={isExternal ? "noopener noreferrer" : (rest["rel"] as string | undefined)}
      style={style}
      target={isExternal ? "_blank" : (rest["target"] as string | undefined)}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Component>
  );
});

export type CardProps = BoxProps & ThemingProps;

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { variant: _variant, size: _size, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["card"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export const CardBody = forwardRef<HTMLDivElement, BoxProps>(function CardBody(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["cardBody"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export const CardHeader = forwardRef<HTMLDivElement, BoxProps>(function CardHeader(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["cardHeader"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export const CardFooter = forwardRef<HTMLDivElement, BoxProps>(function CardFooter(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["cardFooter"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

// ============================================================================
// Lists
// ============================================================================

export type ListProps = Omit<HTMLAttributes<HTMLUListElement>, "color"> &
  StyleProps &
  ThemingProps & {
    spacing?: ResponsiveValue<string | number>;
    styleType?: string;
    stylePosition?: string;
  };

export const List = forwardRef<HTMLUListElement, ListProps>(function List(
  { spacing, variant, size: _size, styleType, stylePosition, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <ul
      ref={ref}
      className={withStyledClass(
        cx(styles["list"], variant && styles[`listVariant_${variant}`]),
        hasStyledClass,
        className
      )}
      role="list"
      style={{
        ...(spacing !== undefined
          ? { display: "flex", flexDirection: "column", gap: resolveSpace(spacing) }
          : {}),
        ...(styleType ? { listStyleType: styleType } : {}),
        ...(stylePosition
          ? { listStylePosition: stylePosition as React.CSSProperties["listStylePosition"] }
          : {}),
        ...style,
      }}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLUListElement>)}
    >
      {children}
    </ul>
  );
});

export const UnorderedList = forwardRef<HTMLUListElement, ListProps>(function UnorderedList(
  { spacing, variant, size: _size, styleType, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <ul
      ref={ref}
      className={withStyledClass(
        cx(styles["unorderedList"], variant && styles[`listVariant_${variant}`]),
        hasStyledClass,
        className
      )}
      style={{
        ...(spacing !== undefined
          ? { display: "flex", flexDirection: "column", gap: resolveSpace(spacing) }
          : {}),
        ...(styleType ? { listStyleType: styleType } : {}),
        ...style,
      }}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLUListElement>)}
    >
      {children}
    </ul>
  );
});

export type OrderedListProps = Omit<OlHTMLAttributes<HTMLOListElement>, "color"> &
  StyleProps &
  ThemingProps & {
    spacing?: ResponsiveValue<string | number>;
  };

export const OrderedList = forwardRef<HTMLOListElement, OrderedListProps>(function OrderedList(
  { spacing, variant, size: _size, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <ol
      ref={ref}
      className={withStyledClass(
        cx(styles["orderedList"], variant && styles[`listVariant_${variant}`]),
        hasStyledClass,
        className
      )}
      style={{
        ...(spacing !== undefined
          ? { display: "flex", flexDirection: "column", gap: resolveSpace(spacing) }
          : {}),
        ...style,
      }}
      {...dataAttrs}
      {...(rest as OlHTMLAttributes<HTMLOListElement>)}
    >
      {children}
    </ol>
  );
});

export const ListItem = forwardRef<HTMLLIElement, BoxProps>(function ListItem(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <li
      ref={ref}
      className={withStyledClass(styles["listItem"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLLIElement>)}
    >
      {children}
    </li>
  );
});

export const ListIcon = forwardRef<SVGSVGElement, IconProps & { as?: ComponentType<IconProps> }>(
  function ListIcon({ className, ...props }, ref) {
    return <Icon ref={ref} className={cx(styles["listIcon"], className)} {...props} />;
  }
);

// ============================================================================
// Table
// ============================================================================

export const TableContainer = forwardRef<HTMLDivElement, BoxProps>(function TableContainer(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["tableContainer"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export type TableProps = Omit<TableHTMLAttributes<HTMLTableElement>, "color"> &
  StyleProps &
  ThemingProps;

export const Table = forwardRef<HTMLTableElement, TableProps>(function Table(
  { variant: _variant, size: _size, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <table
      ref={ref}
      className={withStyledClass(styles["table"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as TableHTMLAttributes<HTMLTableElement>)}
    >
      {children}
    </table>
  );
});

export const Thead = forwardRef<HTMLTableSectionElement, BoxProps>(function Thead(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <thead
      ref={ref}
      className={withStyledClass("", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLTableSectionElement>)}
    >
      {children}
    </thead>
  );
});

export const Tbody = forwardRef<HTMLTableSectionElement, BoxProps>(function Tbody(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <tbody
      ref={ref}
      className={withStyledClass("", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLTableSectionElement>)}
    >
      {children}
    </tbody>
  );
});

export const Tr = forwardRef<HTMLTableRowElement, BoxProps>(function Tr(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <tr
      ref={ref}
      className={withStyledClass("", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLTableRowElement>)}
    >
      {children}
    </tr>
  );
});

export type ThProps = Omit<ThHTMLAttributes<HTMLTableCellElement>, "color"> &
  StyleProps & { isNumeric?: boolean };

export const Th = forwardRef<HTMLTableCellElement, ThProps>(function Th(
  { isNumeric, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <th
      ref={ref}
      className={withStyledClass(styles["th"] ?? "", hasStyledClass, className)}
      style={{ ...(isNumeric ? { textAlign: "right" } : {}), ...style }}
      {...dataAttrs}
      {...(rest as ThHTMLAttributes<HTMLTableCellElement>)}
    >
      {children}
    </th>
  );
});

export type TdProps = Omit<TdHTMLAttributes<HTMLTableCellElement>, "color"> &
  StyleProps & { isNumeric?: boolean };

export const Td = forwardRef<HTMLTableCellElement, TdProps>(function Td(
  { isNumeric, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <td
      ref={ref}
      className={withStyledClass(styles["td"] ?? "", hasStyledClass, className)}
      style={{ ...(isNumeric ? { textAlign: "right" } : {}), ...style }}
      {...dataAttrs}
      {...(rest as TdHTMLAttributes<HTMLTableCellElement>)}
    >
      {children}
    </td>
  );
});

// ============================================================================
// Alert, Avatar, Spinner, SlideFade, chakra factory
// ============================================================================

export type AlertProps = BoxProps &
  ThemingProps & {
    status?: "info" | "warning" | "success" | "error" | "loading" | undefined;
    addRole?: boolean;
  };

export const Alert = forwardRef<HTMLDivElement, AlertProps>(function Alert(
  {
    status = "info",
    addRole = true,
    variant: _variant,
    size: _size,
    className,
    children,
    ...props
  },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(
        cx(styles["alert"], styles[`alertStatus_${status}`]),
        hasStyledClass,
        className
      )}
      role={addRole ? "alert" : undefined}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export const AlertTitle = forwardRef<HTMLDivElement, BoxProps>(function AlertTitle(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["alertTitle"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export const AlertDescription = forwardRef<HTMLDivElement, BoxProps>(function AlertDescription(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["alertDescription"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export type AvatarProps = BoxProps &
  ThemingProps & {
    src?: string;
    name?: string;
    icon?: ReactElement;
  };

export const Avatar = forwardRef<HTMLSpanElement, AvatarProps>(function Avatar(
  { src, name, icon, size: _size, variant: _variant, className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const initials = name
    ? name
        .split(" ")
        .map(part => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : undefined;
  return (
    <BaseAvatar.Root
      ref={ref}
      className={withStyledClass(styles["avatar"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLSpanElement>)}
    >
      {src && <BaseAvatar.Image alt={name ?? ""} className={styles["avatarImage"]} src={src} />}
      <BaseAvatar.Fallback>{icon ?? initials ?? children}</BaseAvatar.Fallback>
    </BaseAvatar.Root>
  );
});

export type SpinnerProps = BoxProps &
  ThemingProps & {
    thickness?: string;
    speed?: string;
    emptyColor?: string;
    label?: string;
  };

export const Spinner = forwardRef<HTMLSpanElement, SpinnerProps>(function Spinner(
  { thickness, speed, emptyColor, size = "md", label = "Loading...", className, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const resolvedSize = resolveResponsive(size);
  const dim =
    resolvedSize === "xs"
      ? "12px"
      : resolvedSize === "sm"
        ? "16px"
        : resolvedSize === "lg"
          ? "32px"
          : resolvedSize === "xl"
            ? "48px"
            : "24px";

  return (
    <span
      ref={ref}
      aria-label={label}
      className={withStyledClass(styles["spinner"] ?? "", hasStyledClass, className)}
      role="status"
      style={{
        width: dim,
        height: dim,
        ...(thickness ? { borderWidth: thickness } : {}),
        ...(speed ? { animationDuration: speed } : {}),
        ...(emptyColor ? { borderBottomColor: emptyColor, borderLeftColor: emptyColor } : {}),
        ...style,
      }}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLSpanElement>)}
    />
  );
});

export type SlideFadeProps = BoxProps & {
  in?: boolean;
  offsetX?: string | number;
  offsetY?: string | number;
  unmountOnExit?: boolean;
};

export const SlideFade = forwardRef<HTMLDivElement, SlideFadeProps>(function SlideFade(
  { in: isIn = true, offsetX = 0, offsetY = 8, unmountOnExit, className, children, ...props },
  ref
) {
  if (!isIn && unmountOnExit) {
    return null;
  }
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  const tx = typeof offsetX === "number" ? `${offsetX}px` : offsetX;
  const ty = typeof offsetY === "number" ? `${offsetY}px` : offsetY;

  return (
    <div
      ref={ref}
      className={withStyledClass(styles["slideFade"] ?? "", hasStyledClass, className)}
      style={{
        opacity: isIn ? 1 : 0,
        transform: isIn ? "none" : `translate(${tx}, ${ty})`,
        ...style,
      }}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

type ChakraFactory = (<T extends ElementType>(
  Component: T,
  options?: { baseStyle?: StyleProps }
) => ComponentType<BoxProps>) &
  Record<string, ComponentType<BoxProps>>;

const chakraFn = <T extends ElementType>(
  Component: T,
  options?: { baseStyle?: StyleProps }
): ComponentType<BoxProps> => {
  const Wrapped = forwardRef<HTMLElement, BoxProps>(function ChakraWrapped(props, ref) {
    const Merged = Component as ElementType;
    return <Merged ref={ref} {...(options?.baseStyle ?? {})} {...props} />;
  });
  Wrapped.displayName = `umami(${typeof Component === "string" ? Component : "Component"})`;
  return Wrapped;
};

export const chakra = new Proxy(chakraFn as ChakraFactory, {
  get(_target, prop: string) {
    const StyledTag = forwardRef<HTMLElement, BoxProps>(function StyledTag(props, ref) {
      return <Box ref={ref} as={prop as ElementType} {...props} />;
    });
    StyledTag.displayName = `umami.${prop}`;
    return StyledTag;
  },
});

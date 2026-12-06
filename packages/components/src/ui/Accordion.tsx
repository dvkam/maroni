import { Accordion as BaseAccordion } from "@base-ui/react/accordion";
import {
  type ButtonHTMLAttributes,
  type ElementType,
  type HTMLAttributes,
  type ReactNode,
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
} from "react";

import { ChevronDownIcon, type IconProps } from "./Icons";
import styles from "./styles/ui.module.css";
import {
  type StyleProps,
  type ThemingProps,
  cx,
  splitStyleProps,
  withStyledClass,
} from "./styleProps";

type AccordionContextValue = {
  openIndices: number[];
  variant?: string | undefined;
  getItemIndex: (id: string) => number;
};

const AccordionContext = createContext<AccordionContextValue>({
  openIndices: [],
  getItemIndex: () => 0,
});

const toIndexArray = (value: number | number[] | undefined): number[] => {
  if (value === undefined) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
};

export type AccordionProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "color" | "onChange" | "defaultValue"
> &
  StyleProps &
  ThemingProps & {
    as?: ElementType;
    allowMultiple?: boolean;
    allowToggle?: boolean;
    index?: number | number[];
    defaultIndex?: number | number[];
    onChange?: (expandedIndex: number | number[]) => void;
    reduceMotion?: boolean;
  };

export const Accordion = forwardRef<HTMLDivElement, AccordionProps>(function Accordion(
  {
    as: _as,
    allowMultiple = false,
    allowToggle: _allowToggle,
    index: controlledIndex,
    defaultIndex,
    onChange,
    variant,
    size: _size,
    reduceMotion: _reduceMotion,
    className,
    children,
    ...props
  },
  ref
) {
  const [internalValue, setInternalValue] = useState<number[]>(() => toIndexArray(defaultIndex));
  const isControlled = controlledIndex !== undefined;
  const openIndices = isControlled ? toIndexArray(controlledIndex) : internalValue;

  const handleValueChange = useCallback(
    (nextValues: unknown[]) => {
      const next = nextValues.map(v => Number(v));
      if (!isControlled) {
        setInternalValue(next);
      }
      if (onChange) {
        onChange(allowMultiple ? next : (next[0] ?? -1));
      }
    },
    [isControlled, onChange, allowMultiple]
  );

  const itemIndexMapRef = useRef<Map<string, number>>(new Map());
  const getItemIndex = useCallback((id: string): number => {
    const existing = itemIndexMapRef.current.get(id);
    if (existing !== undefined) {
      return existing;
    }
    const next = itemIndexMapRef.current.size;
    itemIndexMapRef.current.set(id, next);
    return next;
  }, []);

  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);

  return (
    <AccordionContext value={{ openIndices, variant, getItemIndex }}>
      <BaseAccordion.Root
        ref={ref}
        className={withStyledClass(
          cx(styles["accordionRoot"], variant && styles[`accordionVariant_${variant}`]),
          hasStyledClass,
          className
        )}
        multiple={allowMultiple}
        onValueChange={handleValueChange}
        style={style}
        value={openIndices}
        {...dataAttrs}
        {...(rest as Omit<HTMLAttributes<HTMLDivElement>, "defaultValue">)}
      >
        {children}
      </BaseAccordion.Root>
    </AccordionContext>
  );
});

export type AccordionItemProps = Omit<HTMLAttributes<HTMLDivElement>, "color" | "children"> &
  StyleProps & {
    isDisabled?: boolean;
    __itemIndex?: number;
    children: ReactNode | ((props: { isExpanded: boolean; isDisabled: boolean }) => ReactNode);
  };

export const AccordionItem = forwardRef<HTMLDivElement, AccordionItemProps>(function AccordionItem(
  { isDisabled = false, __itemIndex, className, children, ...props },
  ref
) {
  const { openIndices, getItemIndex } = useContext(AccordionContext);
  const autoId = useId();
  const resolvedIndex = __itemIndex ?? getItemIndex(autoId);
  const isExpanded = openIndices.includes(resolvedIndex);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);

  return (
    <BaseAccordion.Item
      ref={ref}
      className={withStyledClass(styles["accordionItem"] ?? "", hasStyledClass, className)}
      disabled={isDisabled}
      style={style}
      value={resolvedIndex}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {typeof children === "function" ? children({ isExpanded, isDisabled }) : children}
    </BaseAccordion.Item>
  );
});

export type AccordionButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "color"> &
  StyleProps & {
    as?: ElementType;
  };

export const AccordionButton = forwardRef<HTMLButtonElement, AccordionButtonProps>(
  function AccordionButton({ className, children, ...props }, ref) {
    const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
    return (
      <BaseAccordion.Header style={{ margin: 0 }}>
        <BaseAccordion.Trigger
          ref={ref}
          className={withStyledClass(styles["accordionTrigger"] ?? "", hasStyledClass, className)}
          style={style}
          {...dataAttrs}
          {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}
        >
          {children}
        </BaseAccordion.Trigger>
      </BaseAccordion.Header>
    );
  }
);

export type AccordionPanelProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const AccordionPanel = forwardRef<HTMLDivElement, AccordionPanelProps>(
  function AccordionPanel({ className, children, ...props }, ref) {
    const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
    return (
      <BaseAccordion.Panel
        ref={ref}
        className={withStyledClass(styles["accordionPanel"] ?? "", hasStyledClass, className)}
        keepMounted
        style={style}
        {...dataAttrs}
        {...(rest as HTMLAttributes<HTMLDivElement>)}
      >
        {children}
      </BaseAccordion.Panel>
    );
  }
);

export const AccordionIcon = forwardRef<SVGSVGElement, IconProps>(function AccordionIcon(
  { className, ...props },
  ref
) {
  return (
    <ChevronDownIcon ref={ref} className={cx(styles["accordionIcon"], className)} {...props} />
  );
});

import { Popover as BasePopover } from "@base-ui/react/popover";
import {
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  createContext,
  forwardRef,
  isValidElement,
  useCallback,
  useContext,
  useState,
} from "react";

import styles from "./styles/ui.module.css";
import {
  type StyleProps,
  type ThemingProps,
  cx,
  splitStyleProps,
  withStyledClass,
} from "./styleProps";

type PopoverContextValue = {
  variant?: string | undefined;
  side: "top" | "bottom" | "left" | "right";
  align: "start" | "center" | "end";
  sideOffset: number;
  openOnHover: boolean;
  onClose: () => void;
  portalContainer?: HTMLSpanElement | null | undefined;
};

const PopoverContext = createContext<PopoverContextValue>({
  side: "bottom",
  align: "center",
  sideOffset: 8,
  openOnHover: false,
  onClose: () => {},
});

const parsePlacement = (
  placement?: string
): { side: "top" | "bottom" | "left" | "right"; align: "start" | "center" | "end" } => {
  if (!placement) {
    return { side: "bottom", align: "center" };
  }
  const [rawSide, rawAlign] = placement.split("-");
  const side: "top" | "bottom" | "left" | "right" =
    rawSide === "top" || rawSide === "bottom" || rawSide === "left" || rawSide === "right"
      ? rawSide
      : "bottom";
  const align: "start" | "center" | "end" =
    rawAlign === "start" || rawAlign === "end" ? rawAlign : "center";
  return { side, align };
};

export type PopoverProps = ThemingProps & {
  isOpen?: boolean;
  defaultIsOpen?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  placement?: string;
  trigger?: "click" | "hover";
  gutter?: number;
  closeOnBlur?: boolean;
  autoFocus?: boolean;
  returnFocusOnClose?: boolean;
  matchWidth?: boolean;
  isLazy?: boolean;
  children: ReactNode | ((props: { isOpen: boolean; onClose: () => void }) => ReactNode);
};

export const Popover = ({
  isOpen: controlledOpen,
  defaultIsOpen = false,
  onOpen,
  onClose,
  placement,
  trigger = "click",
  gutter = 8,
  variant,
  children,
}: PopoverProps) => {
  const [internalOpen, setInternalOpen] = useState(defaultIsOpen);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!isControlled) {
        setInternalOpen(next);
      }
      if (next) {
        onOpen?.();
      } else {
        onClose?.();
      }
    },
    [isControlled, onOpen, onClose]
  );

  const close = useCallback(() => handleOpenChange(false), [handleOpenChange]);
  const { side, align } = parsePlacement(placement);
  const [portalContainer, setPortalContainer] = useState<HTMLSpanElement | null>(null);

  return (
    <PopoverContext
      value={{
        variant,
        side,
        align,
        sideOffset: gutter,
        openOnHover: trigger === "hover",
        onClose: close,
        portalContainer,
      }}
    >
      <BasePopover.Root onOpenChange={handleOpenChange} open={open}>
        {typeof children === "function" ? children({ isOpen: open, onClose: close }) : children}
      </BasePopover.Root>
      <span ref={setPortalContainer} style={{ display: "contents" }} />
    </PopoverContext>
  );
};

export const PopoverTrigger = ({ children }: { children: ReactNode }) => {
  const { openOnHover } = useContext(PopoverContext);
  if (isValidElement(children)) {
    return (
      <BasePopover.Trigger
        nativeButton={false}
        openOnHover={openOnHover}
        render={children as ReactElement}
      />
    );
  }
  return <BasePopover.Trigger openOnHover={openOnHover}>{children}</BasePopover.Trigger>;
};

export type PopoverContentProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const PopoverContent = forwardRef<HTMLDivElement, PopoverContentProps>(
  function PopoverContent({ className, children, ...props }, ref) {
    const { variant, side, align, sideOffset, portalContainer } = useContext(PopoverContext);
    const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);

    return (
      <BasePopover.Portal container={portalContainer} keepMounted>
        <BasePopover.Positioner
          align={align}
          className={styles["popoverPositioner"]}
          side={side}
          sideOffset={sideOffset}
        >
          <BasePopover.Popup
            ref={ref}
            className={withStyledClass(
              cx(styles["popoverPopup"], variant && styles[`popoverVariant_${variant}`]),
              hasStyledClass,
              className
            )}
            style={style}
            {...dataAttrs}
            {...(rest as HTMLAttributes<HTMLDivElement>)}
          >
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    );
  }
);

export type PopoverBodyProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const PopoverBody = forwardRef<HTMLDivElement, PopoverBodyProps>(function PopoverBody(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["popoverBody"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export const PopoverHeader = forwardRef<
  HTMLElement,
  Omit<HTMLAttributes<HTMLElement>, "color"> & StyleProps
>(function PopoverHeader({ className, children, ...props }, ref) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <header
      ref={ref}
      className={withStyledClass("", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLElement>)}
    >
      {children}
    </header>
  );
});

export const PopoverArrow = forwardRef<
  HTMLDivElement,
  Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps
>(function PopoverArrow({ className, ...props }, ref) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <BasePopover.Arrow
      ref={ref}
      className={withStyledClass(styles["popoverArrow"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    />
  );
});

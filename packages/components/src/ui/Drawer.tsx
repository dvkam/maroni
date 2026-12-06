import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import {
  type ElementType,
  type HTMLAttributes,
  type PropsWithChildren,
  createContext,
  forwardRef,
  useContext,
} from "react";

import { CloseButton, type CloseButtonProps } from "./Primitives";
import styles from "./styles/ui.module.css";
import {
  type StyleProps,
  type ThemingProps,
  cx,
  splitStyleProps,
  withStyledClass,
} from "./styleProps";

type DrawerContextValue = {
  placement: "left" | "right" | "top" | "bottom";
  onClose: () => void;
};

const DrawerContext = createContext<DrawerContextValue>({
  placement: "right",
  onClose: () => {},
});

export type DrawerProps = PropsWithChildren<
  ThemingProps & {
    isOpen: boolean;
    onClose: () => void;
    placement?: "left" | "right" | "top" | "bottom";
    closeOnOverlayClick?: boolean;
    closeOnEsc?: boolean;
    autoFocus?: boolean;
    blockScrollOnMount?: boolean;
    returnFocusOnClose?: boolean;
    trapFocus?: boolean;
    isFullHeight?: boolean;
  }
>;

export const Drawer = ({
  isOpen,
  onClose,
  placement = "right",
  closeOnOverlayClick = true,
  closeOnEsc = true,
  children,
}: DrawerProps) => (
  <DrawerContext value={{ placement, onClose }}>
    <BaseDialog.Root
      disablePointerDismissal={!closeOnOverlayClick}
      onOpenChange={(open, details) => {
        if (!open) {
          if (!closeOnEsc && details.reason === "escape-key") {
            return;
          }
          onClose();
        }
      }}
      open={isOpen}
    >
      <BaseDialog.Portal>{children}</BaseDialog.Portal>
    </BaseDialog.Root>
  </DrawerContext>
);

export type DrawerOverlayProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const DrawerOverlay = forwardRef<HTMLDivElement, DrawerOverlayProps>(function DrawerOverlay(
  { className, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <BaseDialog.Backdrop
      ref={ref}
      className={withStyledClass(styles["modalBackdrop"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    />
  );
});

export type DrawerContentProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const DrawerContent = forwardRef<HTMLDivElement, DrawerContentProps>(function DrawerContent(
  { className, children, ...props },
  ref
) {
  const { placement } = useContext(DrawerContext);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <BaseDialog.Viewport
      className={cx(styles["drawerViewport"], placement === "left" && styles["drawerViewportLeft"])}
    >
      <BaseDialog.Popup
        ref={ref}
        aria-modal="true"
        className={withStyledClass(styles["drawerPopup"] ?? "", hasStyledClass, className)}
        data-placement={placement}
        role="dialog"
        style={style}
        {...dataAttrs}
        {...(rest as HTMLAttributes<HTMLDivElement>)}
      >
        {children}
      </BaseDialog.Popup>
    </BaseDialog.Viewport>
  );
});

export type DrawerHeaderProps = Omit<HTMLAttributes<HTMLElement>, "color"> & StyleProps;

export const DrawerHeader = forwardRef<HTMLElement, DrawerHeaderProps>(function DrawerHeader(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <header
      ref={ref}
      className={withStyledClass(styles["drawerHeader"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLElement>)}
    >
      {children}
    </header>
  );
});

export type DrawerBodyProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> &
  StyleProps & {
    as?: ElementType;
  };

export const DrawerBody = forwardRef<HTMLDivElement, DrawerBodyProps>(function DrawerBody(
  { as: Component = "div", className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <Component
      ref={ref}
      className={withStyledClass(styles["drawerBody"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </Component>
  );
});

export type DrawerFooterProps = Omit<HTMLAttributes<HTMLElement>, "color"> & StyleProps;

export const DrawerFooter = forwardRef<HTMLElement, DrawerFooterProps>(function DrawerFooter(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <footer
      ref={ref}
      className={withStyledClass(styles["drawerFooter"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLElement>)}
    >
      {children}
    </footer>
  );
});

export const DrawerCloseButton = forwardRef<HTMLButtonElement, CloseButtonProps>(
  function DrawerCloseButton({ className, onClick, ...props }, ref) {
    const { onClose } = useContext(DrawerContext);
    return (
      <CloseButton
        ref={ref}
        className={cx(styles["modalCloseButton"], className)}
        onClick={event => {
          onClick?.(event);
          if (!event.defaultPrevented) {
            onClose();
          }
        }}
        {...props}
      />
    );
  }
);

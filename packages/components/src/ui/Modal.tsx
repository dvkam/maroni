import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import {
  type HTMLAttributes,
  type PropsWithChildren,
  type RefObject,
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
  resolveResponsive,
  splitStyleProps,
  withStyledClass,
} from "./styleProps";

type ModalContextValue = {
  size?: string | undefined;
  onClose: () => void;
  inModal: boolean;
};

const ModalContext = createContext<ModalContextValue>({
  onClose: () => {},
  inModal: false,
});

export type ModalProps = PropsWithChildren<
  ThemingProps & {
    isOpen: boolean;
    onClose: () => void;
    isCentered?: boolean;
    closeOnOverlayClick?: boolean;
    closeOnEsc?: boolean;
    autoFocus?: boolean;
    blockScrollOnMount?: boolean;
    motionPreset?: string;
    scrollBehavior?: "inside" | "outside";
    initialFocusRef?: RefObject<HTMLElement | null>;
    finalFocusRef?: RefObject<HTMLElement | null>;
    trapFocus?: boolean;
    preserveScrollBarGap?: boolean;
    returnFocusOnClose?: boolean;
    useInert?: boolean;
  }
>;

export const Modal = ({
  isOpen,
  onClose,
  size,
  closeOnOverlayClick = true,
  closeOnEsc = true,
  children,
}: ModalProps) => {
  const resolvedSize = resolveResponsive(size);
  return (
    <ModalContext value={{ size: resolvedSize, onClose, inModal: true }}>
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
        {isOpen ? <BaseDialog.Portal>{children}</BaseDialog.Portal> : null}
      </BaseDialog.Root>
    </ModalContext>
  );
};

export type ModalOverlayProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const ModalOverlay = forwardRef<HTMLDivElement, ModalOverlayProps>(function ModalOverlay(
  { className, ...props },
  ref
) {
  const { inModal } = useContext(ModalContext);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  if (!inModal) {
    return (
      <div
        ref={ref}
        className={withStyledClass(styles["modalBackdrop"] ?? "", hasStyledClass, className)}
        style={style}
        {...dataAttrs}
        {...(rest as HTMLAttributes<HTMLDivElement>)}
      />
    );
  }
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

export type ModalContentProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> &
  StyleProps & {
    containerProps?: Record<string, unknown>;
  };

export const ModalContent = forwardRef<HTMLDivElement, ModalContentProps>(function ModalContent(
  { containerProps: _containerProps, className, children, ...props },
  ref
) {
  const { size, inModal } = useContext(ModalContext);
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);

  if (!inModal) {
    return (
      <div
        ref={ref}
        aria-modal="true"
        className={withStyledClass(
          cx(styles["modalPopup"], size && styles[`modalSize_${size}`]),
          hasStyledClass,
          className
        )}
        role="dialog"
        style={style}
        {...dataAttrs}
        {...(rest as HTMLAttributes<HTMLDivElement>)}
      >
        {children}
      </div>
    );
  }

  return (
    <BaseDialog.Viewport className={styles["modalViewport"]}>
      <BaseDialog.Popup
        ref={ref}
        aria-modal="true"
        className={withStyledClass(
          cx(styles["modalPopup"], size && styles[`modalSize_${size}`]),
          hasStyledClass,
          className
        )}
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

export type ModalHeaderProps = Omit<HTMLAttributes<HTMLElement>, "color"> & StyleProps;

export const ModalHeader = forwardRef<HTMLElement, ModalHeaderProps>(function ModalHeader(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <header
      ref={ref}
      className={withStyledClass(styles["modalHeader"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLElement>)}
    >
      {children}
    </header>
  );
});

export type ModalBodyProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const ModalBody = forwardRef<HTMLDivElement, ModalBodyProps>(function ModalBody(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["modalBody"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

export type ModalFooterProps = Omit<HTMLAttributes<HTMLElement>, "color"> & StyleProps;

export const ModalFooter = forwardRef<HTMLElement, ModalFooterProps>(function ModalFooter(
  { className, children, ...props },
  ref
) {
  const { style, dataAttrs, hasStyledClass, rest } = splitStyleProps(props);
  return (
    <footer
      ref={ref}
      className={withStyledClass(styles["modalFooter"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...(rest as HTMLAttributes<HTMLElement>)}
    >
      {children}
    </footer>
  );
});

export const ModalCloseButton = forwardRef<HTMLButtonElement, CloseButtonProps>(
  function ModalCloseButton({ className, onClick, ...props }, ref) {
    const { onClose } = useContext(ModalContext);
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

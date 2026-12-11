import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import {
  type HTMLAttributes,
  type PropsWithChildren,
  type RefObject,
  createContext,
  forwardRef,
  useContext,
  useMemo,
} from "react";

import { useBreakpoint } from "./breakpoints";
import { CloseButton, type CloseButtonProps } from "./Primitives";
import styles from "./styles/ui.module.css";
import {
  type StyleProps,
  type ThemingProps,
  cx,
  isResponsiveValue,
  resolveResponsive,
  useStyleProps,
  withStyledClass,
} from "./styleProps";

type ModalContextValue = {
  size?: string | undefined;
  onClose: () => void;
  inModal: boolean;
  /** The modal and its backdrop appear and go at once, without a transition. */
  isStill?: boolean;
};

const ModalContext = createContext<ModalContextValue>({
  onClose: () => {},
  inModal: false,
});

export type ModalActions = BaseDialog.Root.Actions;

export type ModalProps = PropsWithChildren<
  ThemingProps & {
    isOpen: boolean;
    onClose: () => void;
    actionsRef?: RefObject<ModalActions | null>;
    isCentered?: boolean;
    closeOnOverlayClick?: boolean;
    closeOnEsc?: boolean;
    autoFocus?: boolean;
    blockScrollOnMount?: boolean;
    /** "none" opens and closes the modal without a transition; other values keep the default. */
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
  actionsRef,
  size,
  closeOnOverlayClick = true,
  closeOnEsc = true,
  motionPreset,
  children,
}: ModalProps) => {
  const breakpoint = useBreakpoint(isResponsiveValue(size));
  const resolvedSize = resolveResponsive(size, breakpoint);
  const isStill = motionPreset === "none";
  const contextValue = useMemo(
    () => ({ size: resolvedSize, onClose, inModal: true, isStill }),
    [resolvedSize, onClose, isStill]
  );
  return (
    <ModalContext value={contextValue}>
      <BaseDialog.Root
        actionsRef={actionsRef}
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
    </ModalContext>
  );
};

export type ModalOverlayProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> & StyleProps;

export const ModalOverlay = forwardRef<HTMLDivElement, ModalOverlayProps>(function ModalOverlay(
  { className, ...props },
  ref
) {
  const { inModal, isStill } = useContext(ModalContext);
  const { style, dataAttrs, hasStyledClass, rest } = useStyleProps(props);
  if (!inModal) {
    return (
      <div
        ref={ref}
        className={withStyledClass(styles["modalBackdrop"] ?? "", hasStyledClass, className)}
        style={style}
        {...dataAttrs}
        {...rest}
      />
    );
  }
  return (
    <BaseDialog.Backdrop
      ref={ref}
      className={withStyledClass(
        cx(styles["modalBackdrop"], isStill && styles["modalStill"]),
        hasStyledClass,
        className
      )}
      style={style}
      {...dataAttrs}
      {...rest}
    />
  );
});

export type ModalContentProps = Omit<HTMLAttributes<HTMLDivElement>, "color"> &
  StyleProps & {
    containerProps?: Record<string, unknown>;
    /** The element that has the focus when the modal opens; its focus trap keeps it there. */
    initialFocus?: RefObject<HTMLElement | null>;
  };

export const ModalContent = forwardRef<HTMLDivElement, ModalContentProps>(function ModalContent(
  { containerProps: _containerProps, initialFocus, className, children, ...props },
  ref
) {
  const { size, inModal, isStill } = useContext(ModalContext);
  const { style, dataAttrs, hasStyledClass, rest } = useStyleProps(props);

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
        {...rest}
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
        initialFocus={initialFocus}
        className={withStyledClass(
          cx(
            styles["modalPopup"],
            size && styles[`modalSize_${size}`],
            isStill && styles["modalStill"]
          ),
          hasStyledClass,
          className
        )}
        role="dialog"
        style={style}
        {...dataAttrs}
        {...rest}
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
  const { style, dataAttrs, hasStyledClass, rest } = useStyleProps(props);
  return (
    <header
      ref={ref}
      className={withStyledClass(styles["modalHeader"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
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
  const { style, dataAttrs, hasStyledClass, rest } = useStyleProps(props);
  return (
    <div
      ref={ref}
      className={withStyledClass(styles["modalBody"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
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
  const { style, dataAttrs, hasStyledClass, rest } = useStyleProps(props);
  return (
    <footer
      ref={ref}
      className={withStyledClass(styles["modalFooter"] ?? "", hasStyledClass, className)}
      style={style}
      {...dataAttrs}
      {...rest}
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

import { Toast as BaseToast } from "@base-ui/react/toast";
import {
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
  useCallback,
  useMemo,
} from "react";

import styles from "./styles/ui.module.css";
import { cx } from "./styleProps";

export type ToastStatus = "info" | "warning" | "success" | "error" | "loading";

export type ToastRenderProps = {
  id?: string | number | undefined;
  /** The title, inside the part that names the toast. */
  title?: ReactNode;
  /** The description, inside the part that names the toast when it has no title. */
  description?: ReactNode;
  status?: ToastStatus | undefined;
  duration?: number | null | undefined;
  isClosable?: boolean | undefined;
  onClose: () => void;
};

export type UseToastOptions = {
  id?: string | number | undefined;
  title?: ReactNode;
  description?: ReactNode;
  status?: ToastStatus | undefined;
  duration?: number | null | undefined;
  isClosable?: boolean | undefined;
  position?: string | undefined;
  variant?: string | undefined;
  render?: ((props: ToastRenderProps) => ReactNode) | undefined;
};

type ToastData = {
  status?: ToastStatus | undefined;
  isClosable?: boolean | undefined;
  render?: ((props: ToastRenderProps) => ReactNode) | undefined;
  originalId?: string | number | undefined;
};

export type ToastFunction = {
  (options?: UseToastOptions): string | number;
  isActive: (id: string | number) => boolean;
  close: (id: string | number) => void;
  closeAll: () => void;
  update: (id: string | number, options: UseToastOptions) => void;
};

const toastManager = BaseToast.createToastManager();
const activeToastIds = new Map<string, string>();
const allOpenToastIds = new Set<string>();

type ToastCustomContentProps = {
  render: (props: ToastRenderProps) => ReactNode;
  renderProps: ToastRenderProps;
};

const ToastCustomContent = ({ render: Render, renderProps }: ToastCustomContentProps) => (
  <Render {...renderProps} />
);

const isToastData = (value: unknown): value is ToastData =>
  typeof value === "object" && value !== null;

// An error interrupts the screen reader; any other toast waits until it is idle.
const priorityOf = (status: ToastStatus | undefined) => (status === "error" ? "high" : "low");

const hasContent = (node: ReactNode) => node !== undefined && node !== null;

type TextElements = { title: ReactElement; description: ReactElement };

// The toast is named by its Title part and described by its Description part. A toast with only
// a description, as an error usually is, is named by that description.
const labelledText = (
  { title, description }: { title?: ReactNode; description?: ReactNode },
  elements: TextElements
) => {
  if (!hasContent(title)) {
    return {
      title: undefined,
      description: hasContent(description) ? (
        <BaseToast.Title render={elements.description}>{description}</BaseToast.Title>
      ) : undefined,
    };
  }
  return {
    title: <BaseToast.Title render={elements.title}>{title}</BaseToast.Title>,
    description: hasContent(description) ? (
      <BaseToast.Description render={elements.description}>{description}</BaseToast.Description>
    ) : undefined,
  };
};

// A toast the app renders itself gets its text inline, to place inside its own elements.
const INLINE_TEXT: TextElements = { title: <span />, description: <span /> };
const DEFAULT_TEXT: TextElements = { title: <h2 />, description: <p /> };

const ToastList = () => {
  const { toasts, close } = BaseToast.useToastManager();

  return (
    <BaseToast.Portal>
      <BaseToast.Viewport className={styles["toastViewport"]}>
        {toasts.map(toast => {
          const data: ToastData = isToastData(toast.data) ? toast.data : {};
          const handleClose = () => {
            if (data.originalId !== undefined) {
              activeToastIds.delete(String(data.originalId));
            }
            allOpenToastIds.delete(toast.id);
            close(toast.id);
          };
          const text = labelledText(toast, data.render ? INLINE_TEXT : DEFAULT_TEXT);

          return (
            <BaseToast.Root
              key={toast.id}
              className={styles["toastRoot"]}
              swipeDirection={["right", "down"]}
              toast={toast}
            >
              {data.render ? (
                <ToastCustomContent
                  render={data.render}
                  renderProps={{
                    id: data.originalId ?? toast.id,
                    ...text,
                    status: data.status,
                    isClosable: data.isClosable,
                    onClose: handleClose,
                  }}
                />
              ) : (
                <BaseToast.Content
                  className={cx(
                    styles["toastDefault"],
                    data.status === "success" && styles["toastStatus_success"],
                    data.status === "error" && styles["toastStatus_error"],
                    data.status === "warning" && styles["toastStatus_warning"]
                  )}
                >
                  <div>
                    {text.title}
                    {text.description}
                  </div>
                  {data.isClosable !== false && (
                    <BaseToast.Close
                      aria-label="Close"
                      className={styles["closeButton"]}
                      data-maroni-control=""
                      onClick={handleClose}
                    >
                      ×
                    </BaseToast.Close>
                  )}
                </BaseToast.Content>
              )}
            </BaseToast.Root>
          );
        })}
      </BaseToast.Viewport>
    </BaseToast.Portal>
  );
};

export const MaroniToastProvider = ({ children }: PropsWithChildren) => (
  <BaseToast.Provider toastManager={toastManager}>
    {children}
    <ToastList />
  </BaseToast.Provider>
);

export const useToast = (defaultOptions?: UseToastOptions): ToastFunction => {
  const showToast = useCallback(
    (options?: UseToastOptions): string | number => {
      const merged: UseToastOptions = { ...defaultOptions, ...options };
      const customId = merged.id !== undefined ? String(merged.id) : undefined;
      const timeout = merged.duration === null ? 0 : (merged.duration ?? 5000);

      const createdId = toastManager.add<ToastData>({
        id: customId,
        title: merged.title,
        description: merged.description,
        timeout,
        priority: priorityOf(merged.status),
        data: {
          status: merged.status,
          isClosable: merged.isClosable,
          render: merged.render,
          originalId: merged.id,
        },
        onClose: () => {
          if (customId !== undefined) {
            activeToastIds.delete(customId);
          }
          allOpenToastIds.delete(createdId);
        },
      });

      allOpenToastIds.add(createdId);
      if (customId !== undefined) {
        activeToastIds.set(customId, createdId);
      }

      return merged.id ?? createdId;
    },
    [defaultOptions]
  );

  return useMemo((): ToastFunction => {
    const fn = Object.assign((options?: UseToastOptions) => showToast(options), {
      isActive: (id: string | number) => {
        const key = String(id);
        return activeToastIds.has(key) || allOpenToastIds.has(key);
      },
      close: (id: string | number) => {
        const key = String(id);
        const internalId = activeToastIds.get(key) ?? key;
        activeToastIds.delete(key);
        allOpenToastIds.delete(internalId);
        toastManager.close(internalId);
      },
      closeAll: () => {
        const idsToClose = new Set([...activeToastIds.values(), ...allOpenToastIds]);
        for (const internalId of idsToClose) {
          toastManager.close(internalId);
        }
        activeToastIds.clear();
        allOpenToastIds.clear();
      },
      update: (id: string | number, options: UseToastOptions) => {
        const key = String(id);
        const internalId = activeToastIds.get(key) ?? key;
        toastManager.update<ToastData>(internalId, {
          title: options.title,
          description: options.description,
          priority: priorityOf(options.status),
          data: {
            status: options.status,
            isClosable: options.isClosable,
            // An updated toast keeps the look the app gave all its toasts.
            render: options.render ?? defaultOptions?.render,
            originalId: id,
          },
        });
      },
    });
    return fn;
  }, [defaultOptions, showToast]);
};

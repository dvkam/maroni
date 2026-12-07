import { Toast as BaseToast } from "@base-ui/react/toast";
import { type PropsWithChildren, type ReactNode, useCallback, useMemo } from "react";

import styles from "./styles/ui.module.css";
import { cx } from "./styleProps";

export type ToastStatus = "info" | "warning" | "success" | "error" | "loading";

export type ToastRenderProps = {
  id?: string | number | undefined;
  title?: ReactNode;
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

const isToastData = (value: unknown): value is ToastData =>
  typeof value === "object" && value !== null;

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
            close(toast.id);
          };

          return (
            <BaseToast.Root key={toast.id} className={styles["toastRoot"]} toast={toast}>
              {data.render ? (
                data.render({
                  id: data.originalId ?? toast.id,
                  title: toast.title,
                  description: toast.description,
                  status: data.status,
                  isClosable: data.isClosable,
                  onClose: handleClose,
                })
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
                    {toast.title !== undefined && toast.title !== null && (
                      <BaseToast.Title>{toast.title}</BaseToast.Title>
                    )}
                    {toast.description !== undefined && toast.description !== null && (
                      <BaseToast.Description>{toast.description}</BaseToast.Description>
                    )}
                  </div>
                  {data.isClosable !== false && (
                    <BaseToast.Close
                      aria-label="Close"
                      className={styles["closeButton"]}
                      data-umami-control=""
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

export const UmamiToastProvider = ({ children }: PropsWithChildren) => (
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
        },
      });

      if (customId !== undefined) {
        activeToastIds.set(customId, createdId);
      }

      return merged.id ?? createdId;
    },
    [defaultOptions]
  );

  return useMemo((): ToastFunction => {
    const fn = Object.assign((options?: UseToastOptions) => showToast(options), {
      isActive: (id: string | number) => activeToastIds.has(String(id)),
      close: (id: string | number) => {
        const key = String(id);
        const internalId = activeToastIds.get(key) ?? key;
        activeToastIds.delete(key);
        toastManager.close(internalId);
      },
      closeAll: () => {
        for (const internalId of activeToastIds.values()) {
          toastManager.close(internalId);
        }
        activeToastIds.clear();
      },
      update: (id: string | number, options: UseToastOptions) => {
        const key = String(id);
        const internalId = activeToastIds.get(key) ?? key;
        toastManager.update<ToastData>(internalId, {
          title: options.title,
          description: options.description,
          data: {
            status: options.status,
            isClosable: options.isClosable,
            render: options.render,
            originalId: id,
          },
        });
      },
    });
    return fn;
  }, [showToast]);
};

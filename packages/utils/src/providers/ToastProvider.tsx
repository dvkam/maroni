import { type PropsWithChildren, createContext, useContext, useMemo } from "react";

// TODO: fix this type when we have a better toast implementation
export type ToastOptions = Record<string, unknown>;

export type Toast = {
  show?: (options: ToastOptions) => void;
  close?: (id: string | number) => void;
  update?: (id: string | number, options: ToastOptions) => void;
} & ((options: ToastOptions) => unknown);

type ToastContextType = {
  toast: Toast;
};

const ToastContext = createContext<ToastContextType | undefined>(undefined);

/**
 * Hook to get the toast component depending on the environment (web or mobile)
 * @returns the toast instance
 */
export const useCustomToast = () => {
  const toastContext = useContext(ToastContext);
  if (!toastContext) {
    throw new Error("useCustomToast must be used within a ToastProvider");
  }
  return toastContext.toast;
};

export const ToastProvider = ({ children, toast }: PropsWithChildren<{ toast: Toast }>) => {
  const value = useMemo(() => ({ toast }), [toast]);
  return <ToastContext value={value}>{children}</ToastContext>;
};

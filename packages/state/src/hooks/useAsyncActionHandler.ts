import { withTimeout } from "@maroni/core";
import { type ToastOptions, getErrorContext, useCustomToast } from "@maroni/utils";
import { useCallback, useRef, useState } from "react";

import { useAppDispatch } from "./useAppDispatch";
import { errorsActions } from "../slices";

const DEFAULT_ACTION_TIMEOUT_MS = 60_000;

/**
 * Hook for gracefully handling async actions.
 *
 * If an action fails, it'll show a toast with a corresponding message
 * and saves the error details in the error logs.
 *
 * It prevents multiple clicks on a button that triggers an async function.
 *
 * @returns
 *  isLoading - a boolean indicating whether the async action is in progress, is used in UI to disable buttons, showing a spinner, etc.
 *  handleAsyncActionUnsafe - a function that wraps the async function and handles the loading state, errors, and toasts. It throws an error if the async function fails.
 *  handleAsyncAction - same as handleAsyncActionUnsafe, but returns undefined instead of throwing an error.
 */
export const useAsyncActionHandler = () => {
  const [isLoading, setIsLoading] = useState(false);
  const isLoadingRef = useRef(isLoading);
  const toast = useCustomToast();
  const dispatch = useAppDispatch();

  const handleAsyncActionUnsafe = useCallback(
    async <T>(
      fn: () => Promise<T>,
      toastOptions?: ToastOptions | ((error: Error) => ToastOptions),
      timeoutMs: number = DEFAULT_ACTION_TIMEOUT_MS
    ): Promise<T | void> => {
      if (isLoadingRef.current) {
        return;
      }
      isLoadingRef.current = true;
      setIsLoading(true);
      try {
        return timeoutMs > 0 ? await withTimeout(fn, timeoutMs) : await fn();
      } catch (error: unknown) {
        const errorContext = getErrorContext(error, true);

        // Prevent double toast and record of the same error if case of nested handleAsyncActionUnsafe calls.
        // Still we need to re-throw the error to propagate it to the caller.
        // There is no problem with handleAsyncAction calls as they stop the propagation of the error.
        const processedError =
          typeof error === "object" && error !== null
            ? (error as { processed?: boolean })
            : undefined;
        if (!processedError?.processed) {
          if (processedError) {
            processedError.processed = true;
          }

          toast({
            description: errorContext.description,
            status: "error",
            isClosable: true,
            ...(typeof toastOptions === "function" ? toastOptions(error as Error) : toastOptions),
          });

          dispatch(errorsActions.add(errorContext));
        }
        throw error;
      } finally {
        isLoadingRef.current = false;
        setIsLoading(false);
      }
    },
    [dispatch, toast]
  );

  // NOTE: might be helpful for debugging to remove the catch part of this function so that you'd see all the exceptions.
  const handleAsyncAction = useCallback(
    async <T>(
      fn: () => Promise<T>,
      toastOptions?: ToastOptions | ((error: Error) => ToastOptions)
    ): Promise<T | void> => handleAsyncActionUnsafe(fn, toastOptions).catch(() => {}),
    [handleAsyncActionUnsafe]
  );

  return { isLoading, handleAsyncAction, handleAsyncActionUnsafe };
};

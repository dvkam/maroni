import { useToast } from "@maroni/components";
import { errorsActions, useAppDispatch } from "@maroni/state";
import { getErrorContext } from "@maroni/utils";
import { useCallback, useRef } from "react";

export const useReactQueryErrorHandler = () => {
  const dispatch = useAppDispatch();
  const toast = useToast();
  const toastId = "data-fetching-error";
  const lastHandledErrorRef = useRef<unknown>(null);

  return useCallback(
    (error: unknown) => {
      if (error === null || error === undefined) {
        lastHandledErrorRef.current = null;
        return;
      }
      if (lastHandledErrorRef.current === error) {
        return;
      }
      lastHandledErrorRef.current = error;

      // Suppress raw network error toasts while offline; the offline banner covers this state.
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return;
      }

      const context = getErrorContext(error);
      dispatch(errorsActions.add(context));

      // The plain sentence; the address and status of the request stay in the error log.
      if (!toast.isActive(toastId)) {
        toast({
          id: toastId,
          description: `Data fetching error: ${context.message}`,
          status: "error",
          isClosable: true,
          duration: 10000,
        });
      }
      console.error(error);
    },
    [dispatch, toast]
  );
};

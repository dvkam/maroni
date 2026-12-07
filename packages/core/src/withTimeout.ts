import { CustomError } from "@maroni/utils";

// Allows rejecting a promise if it takes more than the specified timeout
export const withTimeout = async <T>(
  fn: () => Promise<T>,
  timeout: number,
  errorMessage?: string
): Promise<T> => {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    fn().finally(() => {
      if (timerId !== undefined) {
        clearTimeout(timerId);
      }
    }),
    new Promise<T>((_, reject) => {
      timerId = setTimeout(() => {
        reject(new CustomError(errorMessage ?? "The operation has timed out"));
      }, timeout);
    }),
  ]);
};

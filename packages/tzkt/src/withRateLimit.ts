import Semaphore from "@chriscdn/promise-semaphore";
import { CustomError } from "@maroni/utils";
import promiseRetry from "promise-retry";

const tzktRateLimiter = new Semaphore(10);

type TzktHttpError = {
  status: number;
  data: unknown;
};

const isTzktHttpError = (error: unknown): error is TzktHttpError =>
  typeof error === "object" &&
  error !== null &&
  "status" in error &&
  typeof error.status === "number" &&
  "data" in error;

const formatErrorData = (data: unknown): string => {
  if (typeof data === "string") {
    return data;
  }
  try {
    return JSON.stringify(data);
  } catch {
    return String(data);
  }
};

export const withRateLimit = async <T>(fn: () => Promise<T>) =>
  tzktRateLimiter
    .acquire()
    .then(async () =>
      promiseRetry(
        async retry => {
          try {
            return await fn();
          } catch (error: unknown) {
            if (
              isTzktHttpError(error) &&
              error.status >= 400 &&
              error.status < 500 &&
              error.status !== 429
            ) {
              throw error;
            }
            return retry(error);
          }
        },
        { retries: 3, minTimeout: 100 }
      )
    )
    .catch((error: unknown) => {
      // tzkt throws HttpError, but doesn't export it
      // default behaviour just shows Error: 504 which isn't very helpful for the user
      if (isTzktHttpError(error)) {
        throw new CustomError(
          `Fetching data from tzkt failed with: ${error.status}, ${formatErrorData(error.data)}`
        );
      }
      throw error;
    })
    .finally(() => tzktRateLimiter.release());

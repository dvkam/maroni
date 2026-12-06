import Semaphore from "@chriscdn/promise-semaphore";
import { CustomError } from "@umami/utils";
import promiseRetry from "promise-retry";

const tzktRateLimiter = new Semaphore(10);

export const withRateLimit = <T>(fn: () => Promise<T>) =>
  tzktRateLimiter
    .acquire()
    .then(() => promiseRetry(retry => fn().catch(retry), { retries: 3, minTimeout: 100 }))
    .catch((error: unknown) => {
      // tzkt throws HttpError, but doesn't export it
      // default behaviour just shows Error: 504 which isn't very helpful for the user
      if (typeof error === "object" && error !== null && "status" in error && "data" in error) {
        throw new CustomError(
          `Fetching data from tzkt failed with: ${String(error.status)}, ${String(error.data)}`
        );
      }
      throw error;
    })
    .finally(() => tzktRateLimiter.release());

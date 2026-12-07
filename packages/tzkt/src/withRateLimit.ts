import { CustomError } from "@maroni/utils";

export type SemaphoreLease = Disposable & { release: () => void };

export class AsyncSemaphore {
  private readonly maxConcurrency: number;
  private activeCount = 0;
  private readonly queue: Array<() => void> = [];

  constructor(maxConcurrency: number) {
    if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1) {
      throw new RangeError(`maxConcurrency must be a positive integer, got ${maxConcurrency}`);
    }
    this.maxConcurrency = maxConcurrency;
  }

  async acquire(): Promise<SemaphoreLease> {
    const createLease = (): SemaphoreLease => {
      let released = false;
      const release = (): void => {
        if (!released) {
          released = true;
          this.release();
        }
      };
      return {
        release,
        [Symbol.dispose]: release,
      };
    };

    if (this.activeCount < this.maxConcurrency) {
      this.activeCount++;
      return Promise.resolve(createLease());
    }

    return new Promise<SemaphoreLease>(resolve => {
      this.queue.push(() => {
        this.activeCount++;
        resolve(createLease());
      });
    });
  }

  private release(): void {
    this.activeCount--;
    const next = this.queue.shift();
    if (next) {
      next();
    }
  }
}

type RetryOptions = {
  retries: number;
  minTimeout: number;
  factor?: number;
  shouldRetry?: (error: unknown) => boolean;
};

const delay = async (ms: number): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });

export const retryWithBackoff = async <T>(
  fn: () => Promise<T>,
  { retries, minTimeout, factor = 2, shouldRetry = () => true }: RetryOptions
): Promise<T> => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      if (attempt >= retries || !shouldRetry(error)) {
        throw error;
      }
      const timeout = minTimeout * factor ** attempt;
      await delay(timeout);
    }
  }
};

const tzktRateLimiter = new AsyncSemaphore(10);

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

const shouldRetryTzktError = (error: unknown): boolean =>
  !(isTzktHttpError(error) && error.status >= 400 && error.status < 500 && error.status !== 429);

export const withRateLimit = async <T>(fn: () => Promise<T>): Promise<T> => {
  const lease = await tzktRateLimiter.acquire();
  try {
    return await retryWithBackoff(fn, {
      retries: 3,
      minTimeout: 100,
      shouldRetry: shouldRetryTzktError,
    });
  } catch (error: unknown) {
    // tzkt throws HttpError, but doesn't export it
    // default behaviour just shows Error: 504 which isn't very helpful for the user
    if (isTzktHttpError(error)) {
      throw new CustomError(
        `Fetching data from tzkt failed with: ${error.status}, ${formatErrorData(error.data)}`
      );
    }
    throw error;
  } finally {
    lease.release();
  }
};

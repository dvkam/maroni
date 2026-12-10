import { CustomError } from "@maroni/utils";

const createAbortError = (): DOMException => new DOMException("Aborted", "AbortError");

const isAbortError = (error: unknown): boolean =>
  (error instanceof DOMException || error instanceof Error) && error.name === "AbortError";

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

  async acquire(signal?: AbortSignal): Promise<SemaphoreLease> {
    if (signal?.aborted) {
      throw createAbortError();
    }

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

    return new Promise<SemaphoreLease>((resolve, reject) => {
      const onAbort = (): void => {
        const index = this.queue.indexOf(grant);
        if (index !== -1) {
          this.queue.splice(index, 1);
        }
        reject(createAbortError());
      };

      const grant = (): void => {
        signal?.removeEventListener("abort", onAbort);
        this.activeCount++;
        resolve(createLease());
      };

      signal?.addEventListener("abort", onAbort, { once: true });
      this.queue.push(grant);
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
  signal?: AbortSignal;
};

const delay = async (ms: number, signal?: AbortSignal): Promise<void> => {
  if (signal?.aborted) {
    throw createAbortError();
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
};

export const retryWithBackoff = async <T>(
  fn: () => Promise<T>,
  { retries, minTimeout, factor = 2, shouldRetry = () => true, signal }: RetryOptions
): Promise<T> => {
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    try {
      return await fn();
    } catch (error: unknown) {
      if (signal?.aborted) {
        throw createAbortError();
      }
      if (isAbortError(error) || attempt >= retries || !shouldRetry(error)) {
        throw error;
      }
      const timeout = minTimeout * factor ** attempt;
      await delay(timeout, signal);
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

export const withRateLimit = async <T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> => {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const lease = await tzktRateLimiter.acquire(signal);
  try {
    return await retryWithBackoff(fn, {
      retries: 3,
      minTimeout: 100,
      shouldRetry: shouldRetryTzktError,
      ...(signal !== undefined ? { signal } : {}),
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

import { CustomError } from "@maroni/utils";

export const TOO_MANY_ATTEMPTS_ERROR =
  "Too many unsuccessful attempts. Please wait a few minutes before trying again.";

export type VaultAttemptState = {
  /** Wrong passwords in a row. A right one sets it back to zero. */
  readonly failedCount: number;
  /** Until when no further attempt is accepted, or null. */
  readonly lockedUntilMs: number | null;
};

/** Where the state is kept between attempts, and between runs of the app. */
export type AttemptStorage = {
  readonly read: () => Promise<VaultAttemptState>;
  readonly write: (state: VaultAttemptState) => Promise<void>;
  readonly clear: () => Promise<void>;
};

/**
 * Slows down guessing the password through the app's own forms.
 *
 * This is a brake in the user interface and nothing more. Someone who can read the device's
 * storage can clear the counter, or try passwords against the encrypted data directly; what
 * protects the data then is the cost of deriving the key from each guess.
 */
export type AttemptLimiter = {
  readonly getState: () => Promise<VaultAttemptState>;
  /** Throws `TOO_MANY_ATTEMPTS_ERROR` while locked. */
  readonly assertNotLocked: (nowMs?: number) => Promise<void>;
  /** Call once per password the user submits, not once per item that password decrypts. */
  readonly recordResult: (success: boolean, nowMs?: number) => Promise<VaultAttemptState>;
  readonly reset: () => Promise<void>;
};

const MINUTE_MS = 60_000;

// The wait after the n-th wrong password in a row. It applies again after every further one.
const lockAfter = (failedCount: number): number => {
  if (failedCount >= 8) {
    return 15 * MINUTE_MS;
  }
  if (failedCount >= 5) {
    return 5 * MINUTE_MS;
  }
  return failedCount >= 3 ? MINUTE_MS : 0;
};

const NO_ATTEMPTS: VaultAttemptState = { failedCount: 0, lockedUntilMs: null };

export const createAttemptLimiter = (storage: AttemptStorage): AttemptLimiter => {
  // One at a time: two results arriving together must not both start from the same count.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = async <T>(step: () => Promise<T>): Promise<T> => {
    const result = last.then(step, step);
    last = result.catch(() => undefined);
    return result;
  };

  return {
    getState: async () => inTurn(storage.read),
    assertNotLocked: async (nowMs = Date.now()) =>
      inTurn(async () => {
        const { lockedUntilMs } = await storage.read();
        if (lockedUntilMs !== null && nowMs < lockedUntilMs) {
          throw new CustomError(TOO_MANY_ATTEMPTS_ERROR);
        }
      }),
    recordResult: async (success, nowMs = Date.now()) =>
      inTurn(async () => {
        if (success) {
          await storage.clear();
          return NO_ATTEMPTS;
        }
        const failedCount = (await storage.read()).failedCount + 1;
        const wait = lockAfter(failedCount);
        const state = { failedCount, lockedUntilMs: wait === 0 ? null : nowMs + wait };
        await storage.write(state);
        return state;
      }),
    reset: async () => inTurn(storage.clear),
  };
};

export const createMemoryAttemptStorage = (): AttemptStorage => {
  let state = NO_ATTEMPTS;
  return {
    read: async () => Promise.resolve(state),
    write: async next => {
      state = next;
      return Promise.resolve();
    },
    clear: async () => {
      state = NO_ATTEMPTS;
      return Promise.resolve();
    },
  };
};

/** What `localStorage` and React Native's AsyncStorage have in common. */
export type AttemptKeyValueStore = {
  readonly getItem: (key: string) => string | null | Promise<string | null>;
  readonly setItem: (key: string, value: string) => void | Promise<void>;
  readonly removeItem: (key: string) => void | Promise<void>;
};

const STORAGE_KEY = "maroni:password-attempts";

const parseState = (stored: string | null): VaultAttemptState => {
  if (stored === null) {
    return NO_ATTEMPTS;
  }
  try {
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== "object" || parsed === null) {
      return NO_ATTEMPTS;
    }
    const failedCount: unknown = Reflect.get(parsed, "failedCount");
    const lockedUntilMs: unknown = Reflect.get(parsed, "lockedUntilMs");
    if (typeof failedCount !== "number" || !Number.isInteger(failedCount) || failedCount < 0) {
      return NO_ATTEMPTS;
    }
    return { failedCount, lockedUntilMs: typeof lockedUntilMs === "number" ? lockedUntilMs : null };
  } catch {
    return NO_ATTEMPTS;
  }
};

/** Keeps the state under one key of a key-value store, so it survives a restart of the app. */
export const createKeyValueAttemptStorage = (store: AttemptKeyValueStore): AttemptStorage => ({
  read: async () => parseState(await store.getItem(STORAGE_KEY)),
  write: async state => {
    await store.setItem(STORAGE_KEY, JSON.stringify(state));
  },
  clear: async () => {
    await store.removeItem(STORAGE_KEY);
  },
});

/**
 * Runs one password submission under the limiter: refuses it while locked, and counts it as
 * wrong only if `isWrongPassword` says the error it ended with means that.
 */
export const withAttemptLimit = async <T>(
  limiter: AttemptLimiter,
  submission: () => Promise<T>,
  isWrongPassword: (error: unknown) => boolean
): Promise<T> => {
  await limiter.assertNotLocked();
  try {
    const result = await submission();
    await limiter.recordResult(true);
    return result;
  } catch (error) {
    if (isWrongPassword(error)) {
      await limiter.recordResult(false);
    }
    throw error;
  }
};

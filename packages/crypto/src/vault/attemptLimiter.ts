import { CustomError } from "@maroni/utils";

const SECOND_MS = 1000;
const MINUTE_MS = 60_000;

// A wait as the user reads it: whole minutes from a minute up, seconds below that. Both are
// rounded up, so that trying again after the time said is always accepted.
const describeWait = (waitMs: number): string => {
  const seconds = Math.max(1, Math.ceil(waitMs / SECOND_MS));
  if (seconds < 60) {
    return seconds === 1 ? "1 second" : `${seconds} seconds`;
  }
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
};

// What the user reads for a password that was checked and did not fit.
const WRONG_PASSWORD_MESSAGE = "Wrong password.";

/**
 * A submitted password was checked and did not fit. `retryAtMs` is when the wait this wrong
 * password started ends, or null when it started none; the message says how long that wait is.
 * `cause` is the error the submission itself ended with.
 */
export class WrongPasswordError extends CustomError {
  readonly retryAtMs: number | null;

  constructor(retryAtMs: number | null, nowMs: number, cause?: unknown) {
    super(
      retryAtMs === null
        ? WRONG_PASSWORD_MESSAGE
        : `${WRONG_PASSWORD_MESSAGE} Too many attempts. Try again in ${describeWait(retryAtMs - nowMs)}.`
    );
    this.name = "WrongPasswordError";
    this.retryAtMs = retryAtMs;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

/**
 * A submission refused because a wait is running: its password was not checked. `retryAtMs` is
 * when the wait ends; the message says how much of it is left at `nowMs`.
 */
export class PasswordWaitError extends CustomError {
  readonly retryAtMs: number;

  constructor(retryAtMs: number, nowMs: number) {
    super(
      `Too many attempts. Try again in ${describeWait(retryAtMs - nowMs)}. The password was not checked.`
    );
    this.name = "PasswordWaitError";
    this.retryAtMs = retryAtMs;
  }
}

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
  /** Throws a `PasswordWaitError` while a wait is running. */
  readonly assertNotLocked: (nowMs?: number) => Promise<void>;
  /**
   * Call once per password the user submits, not once per item that password decrypts. The
   * state it returns has the end of the wait a wrong password starts.
   */
  readonly recordResult: (success: boolean, nowMs?: number) => Promise<VaultAttemptState>;
  readonly reset: () => Promise<void>;
};

/**
 * The wait after the n-th wrong password in a row, longest first. It applies again after every
 * further one. The apps' Security panels describe these waits from this list.
 */
export const ATTEMPT_WAITS: readonly { readonly afterFailures: number; readonly waitMs: number }[] =
  [
    { afterFailures: 8, waitMs: 15 * MINUTE_MS },
    { afterFailures: 5, waitMs: 5 * MINUTE_MS },
    { afterFailures: 3, waitMs: MINUTE_MS },
  ];

const LONGEST_WAIT_MS = Math.max(...ATTEMPT_WAITS.map(({ waitMs }) => waitMs));

/** The wait the `failedCount`-th wrong password in a row starts, or 0 when it starts none. */
export const waitAfterFailures = (failedCount: number): number =>
  ATTEMPT_WAITS.find(({ afterFailures }) => failedCount >= afterFailures)?.waitMs ?? 0;

/**
 * When the running wait ends, or null when none is running.
 *
 * A lock that ends further ahead than the limiter ever waits was not set by it at this time: it
 * comes from a clock that has since been put right, or from damaged data. It does not refuse
 * anyone; the count it came with stays, so the next wrong password sets a proper lock.
 */
export const runningWaitEnd = (
  { lockedUntilMs }: VaultAttemptState,
  nowMs: number
): number | null =>
  lockedUntilMs !== null && nowMs < lockedUntilMs && lockedUntilMs - nowMs <= LONGEST_WAIT_MS
    ? lockedUntilMs
    : null;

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
        const waitEnd = runningWaitEnd(await storage.read(), nowMs);
        if (waitEnd !== null) {
          throw new PasswordWaitError(waitEnd, nowMs);
        }
      }),
    recordResult: async (success, nowMs = Date.now()) =>
      inTurn(async () => {
        if (success) {
          await storage.clear();
          return NO_ATTEMPTS;
        }
        const failedCount = (await storage.read()).failedCount + 1;
        const wait = waitAfterFailures(failedCount);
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

/** The key `createKeyValueAttemptStorage` keeps the state under. */
export const PASSWORD_ATTEMPTS_STORAGE_KEY = "maroni:password-attempts";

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
  read: async () => {
    // A store that cannot be read must not keep the user out of their wallet.
    try {
      return parseState(await store.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY));
    } catch {
      return NO_ATTEMPTS;
    }
  },
  write: async state => {
    await store.setItem(PASSWORD_ATTEMPTS_STORAGE_KEY, JSON.stringify(state));
  },
  clear: async () => {
    await store.removeItem(PASSWORD_ATTEMPTS_STORAGE_KEY);
  },
});

const ignore = () => undefined;

// Trouble with the storage never decides how a submission ends: a state that cannot be read
// counts as no attempts, and a wrong password whose result cannot be recorded is reported as
// wrong, without a wait.
const runSubmission = async <T>(
  limiter: AttemptLimiter,
  submission: () => Promise<T>,
  isWrongPassword: (error: unknown) => boolean
): Promise<T> => {
  const state = await limiter.getState().catch(() => NO_ATTEMPTS);
  const checkedAtMs = Date.now();
  const waitEnd = runningWaitEnd(state, checkedAtMs);
  if (waitEnd !== null) {
    throw new PasswordWaitError(waitEnd, checkedAtMs);
  }
  let result: T;
  try {
    result = await submission();
  } catch (error) {
    if (!isWrongPassword(error)) {
      throw error;
    }
    // The wait is described from the same moment it is counted from.
    const failedAtMs = Date.now();
    const recorded = await limiter.recordResult(false, failedAtMs).catch(() => null);
    throw new WrongPasswordError(recorded?.lockedUntilMs ?? null, failedAtMs, error);
  }
  await limiter.recordResult(true).catch(ignore);
  return result;
};

// The submission last started through each limiter, settled either way. A submission waits for
// the one before it to record its result, so submissions started together cannot all pass the
// lock check before any of their failures is counted.
const lastSubmissions = new WeakMap<AttemptLimiter, Promise<unknown>>();

/**
 * Runs one password submission under the limiter: refuses it while locked, and counts it as
 * wrong only if `isWrongPassword` says the error it ended with means that.
 *
 * A refused submission ends in a `PasswordWaitError` and a wrong password in a
 * `WrongPasswordError`, whose messages are what the user reads. Any other error passes through
 * as it is.
 *
 * Submissions through the same limiter run one after another, so a submission must not itself
 * call `withAttemptLimit` with that limiter.
 */
export const withAttemptLimit = async <T>(
  limiter: AttemptLimiter,
  submission: () => Promise<T>,
  isWrongPassword: (error: unknown) => boolean
): Promise<T> => {
  const previous = lastSubmissions.get(limiter) ?? Promise.resolve();
  const current = previous.then(async () => runSubmission(limiter, submission, isWrongPassword));
  lastSubmissions.set(limiter, current.catch(ignore));
  return current;
};

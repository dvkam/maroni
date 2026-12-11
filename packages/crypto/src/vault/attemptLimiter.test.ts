import {
  type AttemptKeyValueStore,
  type AttemptStorage,
  PASSWORD_ATTEMPTS_STORAGE_KEY,
  PasswordWaitError,
  WrongPasswordError,
  createAttemptLimiter,
  createKeyValueAttemptStorage,
  createMemoryAttemptStorage,
  withAttemptLimit,
} from "./attemptLimiter";

const SECOND = 1000;
const MINUTE = 60_000;
const START = Date.parse("2026-01-01T10:00:00.000Z");

const wrongPassword = new Error("wrong password");
const isWrongPassword = (error: unknown) => error === wrongPassword;

const rightPassword = async () => Promise.resolve("secret");
const enterWrongPassword = async () => Promise.reject(wrongPassword);
const diskError = async () => Promise.reject(new Error("storage unavailable"));

// What the user reads, for each wait the limiter sets.
const WRONG = "Wrong password.";
const startsWait = (wait: string) => `Wrong password. Too many attempts. Try again in ${wait}.`;
const refused = (left: string) =>
  `Too many attempts. Try again in ${left}. The password was not checked.`;

// The error a promise is rejected with.
const failureOf = async (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    value => {
      throw new Error(`Expected a failure, got ${String(value)}`);
    },
    (error: unknown) => error
  );

// Settled outcomes, as the user would see them: the secret, or the message of the error.
const outcomes = (results: PromiseSettledResult<string>[]) =>
  results.map(result =>
    result.status === "fulfilled"
      ? result.value
      : result.reason instanceof Error
        ? result.reason.message
        : String(result.reason)
  );

// A key-value store that answers asynchronously and outlives the limiter, like a device's.
const makeDisk = () => {
  const entries = new Map<string, string>();
  const store: AttemptKeyValueStore = {
    getItem: async key => Promise.resolve(entries.get(key) ?? null),
    setItem: async (key, value) => {
      await Promise.resolve();
      entries.set(key, value);
    },
    removeItem: async key => {
      await Promise.resolve();
      entries.delete(key);
    },
  };
  return { entries, store };
};

describe("createAttemptLimiter", () => {
  it("accepts two wrong passwords and locks for a minute after the third", async () => {
    const limiter = createAttemptLimiter(createMemoryAttemptStorage());

    await limiter.recordResult(false, START);
    await limiter.recordResult(false, START);
    await expect(limiter.assertNotLocked(START)).resolves.toBeUndefined();

    await expect(limiter.recordResult(false, START)).resolves.toEqual({
      failedCount: 3,
      lockedUntilMs: START + MINUTE,
    });
    const refusal = await failureOf(limiter.assertNotLocked(START + MINUTE - 1));
    expect(refusal).toBeInstanceOf(PasswordWaitError);
    expect(refusal).toMatchObject({ retryAtMs: START + MINUTE, message: refused("1 second") });
    await expect(limiter.assertNotLocked(START + MINUTE)).resolves.toBeUndefined();
  });

  it.each([
    [15 * MINUTE, "15 minutes"],
    [14 * MINUTE + 1, "15 minutes"],
    [14 * MINUTE, "14 minutes"],
    [5 * MINUTE, "5 minutes"],
    [2 * MINUTE, "2 minutes"],
    [MINUTE + 1, "2 minutes"],
    [MINUTE, "1 minute"],
    [MINUTE - SECOND + 1, "1 minute"],
    [MINUTE - SECOND, "59 seconds"],
    [40 * SECOND, "40 seconds"],
    [2 * SECOND, "2 seconds"],
    [SECOND + 1, "2 seconds"],
    [SECOND, "1 second"],
    [1, "1 second"],
  ])("with %i ms of the wait left, says to try again in %s", async (leftMs, left) => {
    const storage = createMemoryAttemptStorage();
    const waitEnd = START + 15 * MINUTE;
    await storage.write({ failedCount: 8, lockedUntilMs: waitEnd });

    const refusal = await failureOf(
      createAttemptLimiter(storage).assertNotLocked(waitEnd - leftMs)
    );

    expect(refusal).toBeInstanceOf(PasswordWaitError);
    expect(refusal).toMatchObject({ retryAtMs: waitEnd, message: refused(left) });
  });

  it("waits longer the more wrong passwords follow", async () => {
    const limiter = createAttemptLimiter(createMemoryAttemptStorage());
    const waits: (number | null)[] = [];

    for (let attempt = 1; attempt <= 9; attempt++) {
      const { lockedUntilMs } = await limiter.recordResult(false, START);
      waits.push(lockedUntilMs === null ? null : (lockedUntilMs - START) / MINUTE);
    }

    expect(waits).toEqual([null, null, 1, 1, 5, 5, 5, 15, 15]);
  });

  it("starts over after the right password", async () => {
    const limiter = createAttemptLimiter(createMemoryAttemptStorage());
    await limiter.recordResult(false, START);
    await limiter.recordResult(false, START);

    await expect(limiter.recordResult(true, START)).resolves.toEqual({
      failedCount: 0,
      lockedUntilMs: null,
    });
    await expect(limiter.recordResult(false, START)).resolves.toEqual({
      failedCount: 1,
      lockedUntilMs: null,
    });
  });

  it("counts results that arrive together one after the other", async () => {
    const limiter = createAttemptLimiter(createKeyValueAttemptStorage(makeDisk().store));

    await Promise.all([
      limiter.recordResult(false, START),
      limiter.recordResult(false, START),
      limiter.recordResult(false, START),
    ]);

    await expect(limiter.getState()).resolves.toEqual({
      failedCount: 3,
      lockedUntilMs: START + MINUTE,
    });
  });

  it("keeps the lock across a restart of the app", async () => {
    const disk = makeDisk();
    const before = createAttemptLimiter(createKeyValueAttemptStorage(disk.store));
    for (let attempt = 0; attempt < 3; attempt++) {
      await before.recordResult(false, START);
    }

    const afterRestart = createAttemptLimiter(createKeyValueAttemptStorage(disk.store));

    await expect(afterRestart.assertNotLocked(START + 1)).rejects.toBeInstanceOf(PasswordWaitError);
    await afterRestart.reset();
    expect(disk.entries.size).toBe(0);
  });

  it("treats unreadable stored state as no attempts instead of failing", async () => {
    const disk = makeDisk();
    const limiter = createAttemptLimiter(createKeyValueAttemptStorage(disk.store));

    for (const stored of ["not json", "null", '{"failedCount":"3"}', '{"failedCount":-1}']) {
      disk.entries.set(PASSWORD_ATTEMPTS_STORAGE_KEY, stored);
      await expect(limiter.getState()).resolves.toEqual({ failedCount: 0, lockedUntilMs: null });
    }
  });

  it("honours a lock as long as the longest wait, but not one further ahead", async () => {
    const storage = createMemoryAttemptStorage();
    const limiter = createAttemptLimiter(storage);

    await storage.write({ failedCount: 8, lockedUntilMs: START + 15 * MINUTE });
    await expect(limiter.assertNotLocked(START)).rejects.toThrow(refused("15 minutes"));

    // Set by a clock that was a day ahead, or damaged on disk.
    await storage.write({ failedCount: 3, lockedUntilMs: START + 24 * 60 * MINUTE });
    await expect(limiter.assertNotLocked(START)).resolves.toBeUndefined();
  });
});

const wrongPasswordOf = async (promise: Promise<unknown>): Promise<WrongPasswordError> => {
  const failure = await failureOf(promise);
  if (!(failure instanceof WrongPasswordError)) {
    throw new Error(`Expected a wrong password, got ${String(failure)}`);
  }
  return failure;
};

describe("withAttemptLimit", () => {
  // Only the date is fake: the clock stands still unless a test moves it, and timers run as usual.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: START });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts one submission as one attempt, however many items it tried to decrypt", async () => {
    const limiter = createAttemptLimiter(createMemoryAttemptStorage());
    // One wrong password, three seed phrases: each of the three decryptions fails.
    const changePassword = async () =>
      Promise.all([1, 2, 3].map(async () => Promise.reject(wrongPassword)));

    const failure = await wrongPasswordOf(
      withAttemptLimit(limiter, changePassword, isWrongPassword)
    );

    expect(failure).toMatchObject({ message: WRONG, retryAtMs: null, cause: wrongPassword });
    await expect(limiter.getState()).resolves.toEqual({ failedCount: 1, lockedUntilMs: null });
  });

  it("announces the wait a wrong password starts, with its end and its length", async () => {
    const limiter = createAttemptLimiter(createMemoryAttemptStorage());
    const announced: { message: string; waitMs: number | null }[] = [];

    for (let attempt = 1; attempt <= 9; attempt++) {
      const failure = await wrongPasswordOf(
        withAttemptLimit(limiter, enterWrongPassword, isWrongPassword)
      );
      expect(failure.cause).toBe(wrongPassword);
      const { message, retryAtMs } = failure;
      announced.push({ message, waitMs: retryAtMs === null ? null : retryAtMs - Date.now() });
      // The next password is entered as soon as the wait is over.
      if (retryAtMs !== null) {
        vi.setSystemTime(retryAtMs);
      }
    }

    expect(announced).toEqual([
      { message: WRONG, waitMs: null },
      { message: WRONG, waitMs: null },
      { message: startsWait("1 minute"), waitMs: MINUTE },
      { message: startsWait("1 minute"), waitMs: MINUTE },
      { message: startsWait("5 minutes"), waitMs: 5 * MINUTE },
      { message: startsWait("5 minutes"), waitMs: 5 * MINUTE },
      { message: startsWait("5 minutes"), waitMs: 5 * MINUTE },
      { message: startsWait("15 minutes"), waitMs: 15 * MINUTE },
      { message: startsWait("15 minutes"), waitMs: 15 * MINUTE },
    ]);
  });

  it("refuses a submission during the wait with the time left, without checking its password", async () => {
    const limiter = createAttemptLimiter(createMemoryAttemptStorage());
    for (let attempt = 0; attempt < 3; attempt++) {
      await wrongPasswordOf(withAttemptLimit(limiter, enterWrongPassword, isWrongPassword));
    }
    const unlock = vi.fn(rightPassword);

    vi.setSystemTime(START + 20 * SECOND);
    const refusal = await failureOf(withAttemptLimit(limiter, unlock, isWrongPassword));

    expect(refusal).toBeInstanceOf(PasswordWaitError);
    expect(refusal).toMatchObject({ retryAtMs: START + MINUTE, message: refused("40 seconds") });
    expect(unlock).not.toHaveBeenCalled();
    await expect(limiter.getState()).resolves.toEqual({
      failedCount: 3,
      lockedUntilMs: START + MINUTE,
    });

    vi.setSystemTime(START + MINUTE);
    await expect(withAttemptLimit(limiter, unlock, isWrongPassword)).resolves.toBe("secret");
  });

  it("clears the count on success and leaves it alone for errors that are not a wrong password", async () => {
    const limiter = createAttemptLimiter(createMemoryAttemptStorage());
    await limiter.recordResult(false);

    await expect(
      withAttemptLimit(
        limiter,
        async () => Promise.reject(new Error("Missing seedphrase")),
        isWrongPassword
      )
    ).rejects.toThrow("Missing seedphrase");
    await expect(limiter.getState()).resolves.toMatchObject({ failedCount: 1 });

    await expect(
      withAttemptLimit(limiter, async () => Promise.resolve("secret"), isWrongPassword)
    ).resolves.toBe("secret");
    await expect(limiter.getState()).resolves.toMatchObject({ failedCount: 0 });
  });

  it("does not refuse for a stored lock that is implausibly far ahead, and the next wrong password locks as usual", async () => {
    const storage = createMemoryAttemptStorage();
    const limiter = createAttemptLimiter(storage);
    await storage.write({ failedCount: 3, lockedUntilMs: START + 365 * 24 * 60 * MINUTE });

    const failure = await wrongPasswordOf(
      withAttemptLimit(limiter, enterWrongPassword, isWrongPassword)
    );

    expect(failure).toMatchObject({ message: startsWait("1 minute"), retryAtMs: START + MINUTE });
    await expect(limiter.getState()).resolves.toEqual({
      failedCount: 4,
      lockedUntilMs: START + MINUTE,
    });
    await expect(withAttemptLimit(limiter, rightPassword, isWrongPassword)).rejects.toThrow(
      refused("1 minute")
    );
  });

  it("lets the right password through when the stored state cannot be read", async () => {
    const unreadableStore = createKeyValueAttemptStorage({
      getItem: diskError,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    const unreadableStorage: AttemptStorage = {
      ...createMemoryAttemptStorage(),
      read: diskError,
    };

    for (const storage of [unreadableStore, unreadableStorage]) {
      await expect(
        withAttemptLimit(createAttemptLimiter(storage), rightPassword, isWrongPassword)
      ).resolves.toBe("secret");
    }
  });

  it("keeps the submission's result, and reports a wrong password without a wait, when the result cannot be stored", async () => {
    // Two wrong passwords are stored already, so the next one would start a wait.
    const limiter = createAttemptLimiter(
      createKeyValueAttemptStorage({
        getItem: () => JSON.stringify({ failedCount: 2, lockedUntilMs: null }),
        setItem: diskError,
        removeItem: diskError,
      })
    );

    await expect(withAttemptLimit(limiter, rightPassword, isWrongPassword)).resolves.toBe("secret");
    const failure = await wrongPasswordOf(
      withAttemptLimit(limiter, enterWrongPassword, isWrongPassword)
    );
    expect(failure).toMatchObject({ message: WRONG, retryAtMs: null, cause: wrongPassword });
  });

  it("counts submissions started together as if they were entered one after another", async () => {
    const limiter = createAttemptLimiter(createKeyValueAttemptStorage(makeDisk().store));
    // Slower than the limiter's own steps, as decrypting is.
    const slowWrongPassword = vi.fn<() => Promise<string>>(async () => {
      await new Promise(resolve => {
        setTimeout(resolve, 5);
      });
      throw wrongPassword;
    });

    const results = await Promise.allSettled(
      [1, 2, 3, 4, 5].map(async () => withAttemptLimit(limiter, slowWrongPassword, isWrongPassword))
    );

    expect(outcomes(results)).toEqual([
      WRONG,
      WRONG,
      startsWait("1 minute"),
      refused("1 minute"),
      refused("1 minute"),
    ]);
    expect(slowWrongPassword).toHaveBeenCalledTimes(3);
    await expect(limiter.getState()).resolves.toMatchObject({ failedCount: 3 });
  });
});

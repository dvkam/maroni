import {
  type AttemptKeyValueStore,
  type AttemptStorage,
  PASSWORD_ATTEMPTS_STORAGE_KEY,
  TOO_MANY_ATTEMPTS_ERROR,
  createAttemptLimiter,
  createKeyValueAttemptStorage,
  createMemoryAttemptStorage,
  withAttemptLimit,
} from "./attemptLimiter";

const MINUTE = 60_000;
const START = Date.parse("2026-01-01T10:00:00.000Z");

const wrongPassword = new Error("wrong password");
const isWrongPassword = (error: unknown) => error === wrongPassword;

const rightPassword = async () => Promise.resolve("secret");
const enterWrongPassword = async () => Promise.reject(wrongPassword);
const diskError = async () => Promise.reject(new Error("storage unavailable"));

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
    await expect(limiter.assertNotLocked(START + MINUTE - 1)).rejects.toThrow(
      TOO_MANY_ATTEMPTS_ERROR
    );
    await expect(limiter.assertNotLocked(START + MINUTE)).resolves.toBeUndefined();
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

    await expect(afterRestart.assertNotLocked(START + 1)).rejects.toThrow(TOO_MANY_ATTEMPTS_ERROR);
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
    await expect(limiter.assertNotLocked(START)).rejects.toThrow(TOO_MANY_ATTEMPTS_ERROR);

    // Set by a clock that was a day ahead, or damaged on disk.
    await storage.write({ failedCount: 3, lockedUntilMs: START + 24 * 60 * MINUTE });
    await expect(limiter.assertNotLocked(START)).resolves.toBeUndefined();
  });
});

describe("withAttemptLimit", () => {
  it("counts one submission as one attempt, however many items it tried to decrypt", async () => {
    const limiter = createAttemptLimiter(createMemoryAttemptStorage());
    // One wrong password, three seed phrases: each of the three decryptions fails.
    const changePassword = async () =>
      Promise.all([1, 2, 3].map(async () => Promise.reject(wrongPassword)));

    await expect(withAttemptLimit(limiter, changePassword, isWrongPassword)).rejects.toBe(
      wrongPassword
    );

    await expect(limiter.getState()).resolves.toEqual({ failedCount: 1, lockedUntilMs: null });
  });

  it("does not run the submission while locked, even with the right password", async () => {
    const limiter = createAttemptLimiter(createMemoryAttemptStorage());
    for (let attempt = 0; attempt < 3; attempt++) {
      await limiter.recordResult(false);
    }
    const unlock = vi.fn<() => Promise<string>>().mockResolvedValue("secret");

    await expect(withAttemptLimit(limiter, unlock, isWrongPassword)).rejects.toThrow(
      TOO_MANY_ATTEMPTS_ERROR
    );
    expect(unlock).not.toHaveBeenCalled();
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
    await storage.write({ failedCount: 3, lockedUntilMs: Date.now() + 365 * 24 * 60 * MINUTE });

    await expect(withAttemptLimit(limiter, enterWrongPassword, isWrongPassword)).rejects.toBe(
      wrongPassword
    );

    const { failedCount, lockedUntilMs } = await limiter.getState();
    expect(failedCount).toBe(4);
    expect(lockedUntilMs).toBeGreaterThan(Date.now());
    expect(lockedUntilMs).toBeLessThanOrEqual(Date.now() + MINUTE);
    await expect(withAttemptLimit(limiter, rightPassword, isWrongPassword)).rejects.toThrow(
      TOO_MANY_ATTEMPTS_ERROR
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

  it("keeps the submission's result or wrong-password error when the result cannot be stored", async () => {
    const limiter = createAttemptLimiter(
      createKeyValueAttemptStorage({
        getItem: () => null,
        setItem: diskError,
        removeItem: diskError,
      })
    );

    await expect(withAttemptLimit(limiter, rightPassword, isWrongPassword)).resolves.toBe("secret");
    await expect(withAttemptLimit(limiter, enterWrongPassword, isWrongPassword)).rejects.toBe(
      wrongPassword
    );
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
      "wrong password",
      "wrong password",
      "wrong password",
      TOO_MANY_ATTEMPTS_ERROR,
      TOO_MANY_ATTEMPTS_ERROR,
    ]);
    expect(slowWrongPassword).toHaveBeenCalledTimes(3);
    await expect(limiter.getState()).resolves.toMatchObject({ failedCount: 3 });
  });
});

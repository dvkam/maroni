import {
  type AttemptKeyValueStore,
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
      disk.entries.set("maroni:password-attempts", stored);
      await expect(limiter.getState()).resolves.toEqual({ failedCount: 0, lockedUntilMs: null });
    }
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
});

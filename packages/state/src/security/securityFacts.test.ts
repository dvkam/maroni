import {
  AES_MODE,
  ATTEMPT_WAITS,
  PASSWORD_KEY_DERIVATION,
  createMemoryAttemptStorage,
} from "@maroni/crypto";

import {
  LIMITS,
  NO_BIOMETRIC_UNLOCK,
  SECRETS_ENCRYPTED,
  WRONG_PASSWORD_WAITS,
  formatDuration,
} from "./securityFacts";
import { configurePasswordAttemptStorage, readPasswordAttempts } from "../utils/passwordAttempts";

const MINUTE = 60_000;
const START = Date.parse("2026-01-01T10:00:00.000Z");

describe("the shared security statements", () => {
  it("state the key derivation the code uses", () => {
    const iterations = PASSWORD_KEY_DERIVATION.iterations.toLocaleString("en-US");

    expect(SECRETS_ENCRYPTED.text).toContain(`takes ${iterations} rounds of hashing`);
    expect(SECRETS_ENCRYPTED.detail).toBe(
      `${AES_MODE} with a ${PASSWORD_KEY_DERIVATION.keyBits}-bit key from ` +
        `${PASSWORD_KEY_DERIVATION.algorithm}-${PASSWORD_KEY_DERIVATION.hash}, ${iterations} ` +
        "iterations, and a new random salt for each secret."
    );
  });

  it("state every wait of the attempt limiter, from the fewest wrong passwords up", () => {
    const waits = ATTEMPT_WAITS.toSorted((a, b) => a.afterFailures - b.afterFailures);
    const mentions = waits.map(({ afterFailures, waitMs }) => {
      const at = WRONG_PASSWORD_WAITS.text.search(
        new RegExp(`the ${afterFailures}(st|nd|rd|th)\\b[^.]*?${formatDuration(waitMs)}`)
      );
      expect(at).toBeGreaterThanOrEqual(0);
      return at;
    });

    expect(mentions).toEqual(mentions.toSorted((a, b) => a - b));
    expect(WRONG_PASSWORD_WAITS.text).toContain("The right password sets the count back to zero.");
  });

  // The desktop app has no passkey unlock; only the web app's own statements change with it.
  it("keep saying that there is no fingerprint, face or passkey unlock where there is none", () => {
    expect(LIMITS).toContain(NO_BIOMETRIC_UNLOCK);
    expect(NO_BIOMETRIC_UNLOCK.title).toBe("No fingerprint, face or passkey unlock");
  });

  it.each([
    [60_000, "1 minute"],
    [30 * MINUTE, "30 minutes"],
    [1000, "1 second"],
    [42_500, "43 seconds"],
  ])("say %i ms as %s", (ms, said) => {
    expect(formatDuration(ms)).toBe(said);
  });
});

const storeState = async (failedCount: number, lockedUntilMs: number | null) => {
  const storage = createMemoryAttemptStorage();
  await storage.write({ failedCount, lockedUntilMs });
  configurePasswordAttemptStorage(storage);
};

describe("readPasswordAttempts", () => {
  it("reads no attempts, and the third wrong password as the first to wait", async () => {
    await storeState(0, null);

    await expect(readPasswordAttempts(START)).resolves.toEqual({
      failedCount: 0,
      waitEndsAtMs: null,
      nextWait: { afterMoreFailures: 3, waitMs: MINUTE },
    });
  });

  it("reads a running wait until it ends, without recording anything", async () => {
    await storeState(4, START + MINUTE);

    await expect(readPasswordAttempts(START)).resolves.toEqual({
      failedCount: 4,
      waitEndsAtMs: START + MINUTE,
      nextWait: { afterMoreFailures: 1, waitMs: 5 * MINUTE },
    });
    await expect(readPasswordAttempts(START + MINUTE)).resolves.toEqual({
      failedCount: 4,
      waitEndsAtMs: null,
      nextWait: { afterMoreFailures: 1, waitMs: 5 * MINUTE },
    });
  });

  it("does not show a lock further ahead than the limiter ever waits as a wait", async () => {
    await storeState(3, START + 24 * 60 * MINUTE);

    await expect(readPasswordAttempts(START)).resolves.toMatchObject({
      failedCount: 3,
      waitEndsAtMs: null,
    });
  });
});

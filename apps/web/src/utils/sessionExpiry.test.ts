import { NONCE_NAME } from "@maroni/state";

import { restoreSessionExpiry, startSessionExpiry } from "./sessionExpiry";

describe("web session expiry", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.setItem(NONCE_NAME, "test-nonce");
    localStorage.setItem(NONCE_NAME, "encrypted-test-nonce");
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.useRealTimers();
  });

  it("uses the original login deadline when restoring a session", () => {
    startSessionExpiry();
    vi.advanceTimersByTime(20 * 60 * 1000);
    expect(restoreSessionExpiry()).toBe(true);

    vi.advanceTimersByTime(10 * 60 * 1000);

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(localStorage.getItem(NONCE_NAME)).toBe("encrypted-test-nonce");
  });

  it("requires unlock if a stored session has no deadline", () => {
    expect(restoreSessionExpiry()).toBe(false);
    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(localStorage.getItem(NONCE_NAME)).toBe("encrypted-test-nonce");
  });
});

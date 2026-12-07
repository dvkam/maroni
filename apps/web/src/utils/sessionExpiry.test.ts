import { NONCE_NAME } from "@maroni/state";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";

import { reloadWithSession, restoreSessionExpiry, startSessionExpiry } from "./sessionExpiry";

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

  describe("restoring a wallet backup", () => {
    beforeEach(mockWindowLocation);
    afterEach(restoreOriginalWindowLocation);

    it("gives the restored wallet a fresh deadline before startup", () => {
      sessionStorage.setItem("sessionExpiresAt", "1000");

      reloadWithSession("restored-nonce");

      expect(window.location.reload).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(NONCE_NAME)).toBe("restored-nonce");
      expect(sessionStorage.getItem("sessionExpiresAt")).toBe(String(Date.now() + 30 * 60 * 1000));
      expect(restoreSessionExpiry()).toBe(true);
    });

    it("keeps the existing nonce and deadline if reload fails", () => {
      sessionStorage.setItem("sessionExpiresAt", "1000");
      vi.mocked(window.location.reload).mockImplementation(() => {
        throw new Error("Reload failed");
      });

      expect(() => reloadWithSession("restored-nonce")).toThrow("Reload failed");

      expect(sessionStorage.getItem(NONCE_NAME)).toBe("test-nonce");
      expect(sessionStorage.getItem("sessionExpiresAt")).toBe("1000");
    });
  });
});

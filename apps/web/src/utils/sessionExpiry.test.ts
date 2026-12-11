import { NONCE_NAME, PASSKEY_UNLOCK_KEY } from "@maroni/state";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";

import { clearQueryCacheBeforeLeaving, clearQueryCacheOfLockedWallet } from "./queryCache";
import { reloadWithSession, restoreSessionExpiry, startSessionExpiry } from "./sessionExpiry";

vi.mock("./queryCache", () => ({
  clearQueryCacheBeforeLeaving: vi.fn().mockResolvedValue(undefined),
  clearQueryCacheOfLockedWallet: vi.fn(),
}));

const SESSION_DURATION = 30 * 60 * 1000;

describe("web session expiry", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockWindowLocation();
    window.location.replace = vi.fn();
    sessionStorage.setItem(NONCE_NAME, "test-nonce");
    localStorage.setItem(NONCE_NAME, "encrypted-test-nonce");
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    restoreOriginalWindowLocation();
    vi.useRealTimers();
  });

  it("uses the original login deadline when restoring a session", async () => {
    startSessionExpiry();
    vi.advanceTimersByTime(20 * 60 * 1000);
    expect(restoreSessionExpiry()).toBe(true);
    expect(clearQueryCacheOfLockedWallet).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(localStorage.getItem(NONCE_NAME)).toBe("encrypted-test-nonce");
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });

  describe("when the session expires while the app is open", () => {
    it("clears the cached wallet data before redirecting", async () => {
      const { promise: clearing, resolve: finishClearing } = Promise.withResolvers<void>();
      vi.mocked(clearQueryCacheBeforeLeaving).mockReturnValueOnce(clearing);
      startSessionExpiry();

      await vi.advanceTimersByTimeAsync(SESSION_DURATION - 1);
      expect(clearQueryCacheBeforeLeaving).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
      expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);
      expect(window.location.replace).not.toHaveBeenCalled();

      finishClearing();
      await vi.advanceTimersByTimeAsync(0);
      expect(window.location.replace).toHaveBeenCalledWith("/");
    });

    it("still redirects if clearing the cached wallet data fails", async () => {
      vi.mocked(clearQueryCacheBeforeLeaving).mockRejectedValueOnce(new Error("Clearing failed"));
      startSessionExpiry();

      await vi.advanceTimersByTimeAsync(SESSION_DURATION);

      expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
      expect(window.location.replace).toHaveBeenCalledWith("/");
    });
  });

  describe("when a stored session cannot be restored on startup", () => {
    it("requires unlock and clears the cached wallet data if the session has no deadline", () => {
      expect(restoreSessionExpiry()).toBe(false);

      expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
      expect(localStorage.getItem(NONCE_NAME)).toBe("encrypted-test-nonce");
      expect(clearQueryCacheOfLockedWallet).toHaveBeenCalledTimes(1);
    });

    it("requires unlock and clears the cached wallet data if the session already expired", () => {
      sessionStorage.setItem("sessionExpiresAt", String(Date.now() - 1));

      expect(restoreSessionExpiry()).toBe(false);

      expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
      expect(clearQueryCacheOfLockedWallet).toHaveBeenCalledTimes(1);
      expect(window.location.replace).not.toHaveBeenCalled();
    });

    it("clears the cached wallet data if the session nonce is removed while the tab is open", () => {
      startSessionExpiry();
      sessionStorage.removeItem(NONCE_NAME);

      document.dispatchEvent(new Event("visibilitychange"));

      expect(clearQueryCacheOfLockedWallet).toHaveBeenCalledTimes(1);
      expect(window.location.replace).not.toHaveBeenCalled();
    });
  });

  // Passkey unlock is for exactly these: a tab that ran out of time or was closed.
  describe("passkey unlock", () => {
    beforeEach(() => {
      localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
    });

    it("stays on when the session runs out", async () => {
      startSessionExpiry();

      await vi.advanceTimersByTimeAsync(SESSION_DURATION);

      expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
      expect(window.location.replace).toHaveBeenCalledWith("/");
      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBe("sealed key");
    });

    it("stays on when a tab starts without a session, as after the tab was closed", () => {
      sessionStorage.clear();

      expect(restoreSessionExpiry()).toBe(false);

      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBe("sealed key");
    });
  });

  describe("restoring a wallet backup", () => {
    it("gives the restored wallet a fresh deadline before startup", () => {
      sessionStorage.setItem("sessionExpiresAt", "1000");

      reloadWithSession("restored-nonce");

      expect(window.location.reload).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(NONCE_NAME)).toBe("restored-nonce");
      expect(sessionStorage.getItem("sessionExpiresAt")).toBe(
        String(Date.now() + SESSION_DURATION)
      );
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

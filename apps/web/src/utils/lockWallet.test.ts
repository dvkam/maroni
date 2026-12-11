import { NONCE_NAME, PASSKEY_UNLOCK_KEY, WRAPPED_NONCE_KEY } from "@maroni/state";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";

import { lockWallet } from "./lockWallet";
import { clearQueryCacheBeforeLeaving } from "./queryCache";

vi.mock("./queryCache", () => ({
  clearQueryCacheBeforeLeaving: vi.fn().mockResolvedValue(undefined),
}));

describe("lockWallet", () => {
  beforeEach(() => {
    mockWindowLocation();
  });

  afterEach(() => {
    restoreOriginalWindowLocation();
  });

  it("ends this tab's session, turns off passkey unlock and keeps the wallet", async () => {
    localStorage.setItem(WRAPPED_NONCE_KEY, "wrapped key");
    localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
    sessionStorage.setItem(NONCE_NAME, "session key");

    await lockWallet();

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBe("wrapped key");
    expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });
});

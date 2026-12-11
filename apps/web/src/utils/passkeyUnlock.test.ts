import { createPasskeyUnlock } from "@maroni/crypto";
import { NONCE_NAME, PASSKEY_UNLOCK_KEY, WRAPPED_NONCE_KEY } from "@maroni/state";
import { type FakePasskeyAuthenticator } from "@maroni/test-utils";

import { browserPasskeyAuthenticator } from "./passkeyAuthenticator";
import { unlockTabWithPasskey } from "./passkeyUnlock";
import { openUnlockedWallet, store } from "./store";

vi.mock("./passkeyAuthenticator", async () => {
  const { createFakePasskeyAuthenticator } = await import("@maroni/test-utils");
  return { browserPasskeyAuthenticator: createFakePasskeyAuthenticator() };
});

vi.mock("./store", () => ({
  openUnlockedWallet: vi.fn(),
  store: { dispatch: vi.fn() },
}));

// Whether the wallet is open in this tab; a test opens it while the passkey prompt is open.
const opened = vi.hoisted(() => ({ persistor: null as object | null }));
vi.mock("./persistor", () => ({
  get persistor() {
    return opened.persistor;
  },
  setupPersistor: vi.fn(),
  clearPersistor: vi.fn(),
}));

const passkeys = browserPasskeyAuthenticator as unknown as FakePasskeyAuthenticator;
const SESSION_KEY = "5e55".repeat(16);
const WRAPPED_KEY = "the wrapped key of the stored wallet";

beforeEach(async () => {
  opened.persistor = null;
  localStorage.setItem(WRAPPED_NONCE_KEY, WRAPPED_KEY);
  localStorage.setItem(
    PASSKEY_UNLOCK_KEY,
    await createPasskeyUnlock({
      authenticator: passkeys,
      secret: SESSION_KEY,
      binding: WRAPPED_KEY,
    })
  );
});

describe("unlockTabWithPasskey", () => {
  it("opens the wallet with the session key the passkey unsealed", async () => {
    await unlockTabWithPasskey();

    expect(sessionStorage.getItem(NONCE_NAME)).toBe(SESSION_KEY);
    expect(openUnlockedWallet).toHaveBeenCalledExactlyOnceWith(SESSION_KEY);
  });

  it("changes nothing when the password unlocked the tab while the prompt was open", async () => {
    const get = passkeys.get;
    vi.spyOn(passkeys, "get").mockImplementationOnce(async options => {
      const answer = await get(options);
      opened.persistor = {};
      return answer;
    });

    await unlockTabWithPasskey();

    expect(openUnlockedWallet).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
  });

  it("leaves the tab locked and the store empty when the wallet cannot be opened", async () => {
    vi.mocked(openUnlockedWallet).mockImplementationOnce(() => {
      throw new Error("Storage failed");
    });

    await expect(unlockTabWithPasskey()).rejects.toThrow("Storage failed");

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(store.dispatch).toHaveBeenCalledWith({ type: "RESET_ALL" });
  });
});

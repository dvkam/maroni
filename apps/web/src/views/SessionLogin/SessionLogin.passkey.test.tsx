import { mockMnemonicAccount } from "@maroni/core";
import { PASSWORD_ATTEMPTS_STORAGE_KEY, createPasskeyUnlock } from "@maroni/crypto";
import { NONCE_NAME, PASSKEY_UNLOCK_KEY, WRAPPED_NONCE_KEY } from "@maroni/state";
import { type FakePasskeyAuthenticator, encryptedMnemonic1 } from "@maroni/test-utils";

import { SessionLogin } from "./SessionLogin";
import { render, screen, userEvent, waitFor } from "../../testUtils";
import { browserPasskeyAuthenticator } from "../../utils/passkeyAuthenticator";
import { openUnlockedWallet, setupPersistence } from "../../utils/store";

// The browser's passkeys, played by the repository's fake authenticator.
vi.mock("../../utils/passkeyAuthenticator", async () => {
  const { createFakePasskeyAuthenticator } = await import("@maroni/test-utils");
  return { browserPasskeyAuthenticator: createFakePasskeyAuthenticator() };
});

vi.mock("../../utils/store", () => ({
  setupPersistence: vi.fn(),
  openUnlockedWallet: vi.fn(),
  store: { dispatch: vi.fn() },
}));

// A locked tab: nothing is open yet.
vi.mock("../../utils/persistor", () => ({
  persistor: null,
  setupPersistor: vi.fn(),
  clearPersistor: vi.fn(),
}));

const passkeys = browserPasskeyAuthenticator as unknown as FakePasskeyAuthenticator;

const account = mockMnemonicAccount(0);
// The key the stored wallet data is encrypted with, and the stored copy it is bound to.
const SESSION_KEY = "5e55".repeat(16);
const WRAPPED_KEY = '{"v":1,"alg":"hkdf-aes-gcm","salt":"…","iv":"…","ct":"…"}';
// Two wrong passwords so far, which a passkey must neither add to nor reset.
const ATTEMPTS = JSON.stringify({ failedCount: 2, lockedUntilMs: null });

const storeWallet = () => {
  localStorage.setItem(
    "maroni:persist:v1:accounts",
    JSON.stringify({
      defaultAccount: JSON.stringify(account),
      seedPhrases: JSON.stringify({ [account.seedFingerPrint]: encryptedMnemonic1 }),
    })
  );
  localStorage.setItem(WRAPPED_NONCE_KEY, WRAPPED_KEY);
  localStorage.setItem(PASSWORD_ATTEMPTS_STORAGE_KEY, ATTEMPTS);
};

const turnOnPasskeyUnlock = async () => {
  localStorage.setItem(
    PASSKEY_UNLOCK_KEY,
    await createPasskeyUnlock({
      authenticator: passkeys,
      secret: SESSION_KEY,
      binding: WRAPPED_KEY,
    })
  );
  passkeys.calls.create.length = 0;
  passkeys.calls.get.length = 0;
};

// A browser with WebAuthn, in a secure context, whose main pointer is a mouse.
const supportPasskeys = () => {
  vi.stubGlobal("PublicKeyCredential", vi.fn());
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({ matches: query === "(pointer: fine)", media: query }))
  );
  Object.defineProperty(navigator, "credentials", { value: {}, configurable: true });
};

const passkeyButton = () => screen.queryByRole("button", { name: "Unlock with passkey" });

beforeEach(() => {
  Object.assign(passkeys.settings, { verifiesUser: true, prf: true, prfOnCreate: true });
  storeWallet();
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "credentials");
});

describe("<SessionLogin /> with passkey unlock", () => {
  it("offers the passkey after the password, and prompts for nothing by itself", async () => {
    supportPasskeys();
    await turnOnPasskeyUnlock();

    render(<SessionLogin />);

    expect(passkeyButton()).toBeVisible();
    expect(screen.getByLabelText("Password")).toBeEnabled();
    const buttons = screen.getAllByRole("button").map(button => button.textContent);
    expect(buttons.indexOf("Unlock")).toBeLessThan(buttons.indexOf("Unlock with passkey"));
    expect(passkeys.calls.get).toHaveLength(0);
  });

  it("offers only the password where passkey unlock is not set up", () => {
    supportPasskeys();

    render(<SessionLogin />);

    expect(screen.getByRole("form", { name: "Unlock wallet" })).toBeVisible();
    expect(passkeyButton()).not.toBeInTheDocument();
  });

  it("offers only the password in a browser without passkeys, and keeps the setting", async () => {
    await turnOnPasskeyUnlock();

    render(<SessionLogin />);

    expect(passkeyButton()).not.toBeInTheDocument();
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).not.toBeNull();
  });

  it("opens the wallet with the sealed key, as the password would, on a click", async () => {
    supportPasskeys();
    await turnOnPasskeyUnlock();
    const user = userEvent.setup();
    render(<SessionLogin />);

    await user.click(passkeyButton()!);

    await waitFor(() => expect(openUnlockedWallet).toHaveBeenCalledWith(SESSION_KEY));
    expect(sessionStorage.getItem(NONCE_NAME)).toBe(SESSION_KEY);
    expect(passkeys.calls.get).toHaveLength(1);
    expect(setupPersistence).not.toHaveBeenCalled();
    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBe(ATTEMPTS);
  });

  it.each([
    [
      "a cancelled prompt",
      () =>
        passkeys.failNextWith(new DOMException("The operation was cancelled.", "NotAllowedError")),
      "The passkey prompt closed. Use your password, or try the passkey again.",
    ],
    [
      "a passkey that did not check the user",
      () => {
        passkeys.settings.verifiesUser = false;
      },
      "Your passkey didn't check your fingerprint, face or PIN. Use your password.",
    ],
  ])(
    "returns to the password after %s, without counting a wrong password",
    async (_name, failNext, message) => {
      supportPasskeys();
      await turnOnPasskeyUnlock();
      const user = userEvent.setup();
      render(<SessionLogin />);

      failNext();
      await user.click(passkeyButton()!);

      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(message));
      expect(screen.getByLabelText("Password")).toHaveFocus();
      expect(screen.getByLabelText("Password")).toBeValid();
      expect(passkeyButton()).toBeEnabled();
      expect(openUnlockedWallet).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
      expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBe(ATTEMPTS);
      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).not.toBeNull();
    }
  );

  it("removes a sealed key that does not open, and the button with it", async () => {
    supportPasskeys();
    await turnOnPasskeyUnlock();
    // The stored wallet was replaced meanwhile, so the seal no longer fits it.
    localStorage.setItem(WRAPPED_NONCE_KEY, "the wrapped key of another wallet");
    const user = userEvent.setup();
    render(<SessionLogin />);

    await user.click(passkeyButton()!);

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Passkey unlock no longer works in this browser and is now off. Use your password."
      )
    );
    expect(passkeyButton()).not.toBeInTheDocument();
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(openUnlockedWallet).not.toHaveBeenCalled();
    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBe(ATTEMPTS);
  });
});

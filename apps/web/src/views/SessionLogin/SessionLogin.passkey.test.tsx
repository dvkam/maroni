import { createRequire } from "node:module";

import { type MaroniApi, installMaroniUi } from "@maroni/components";
import { mockMnemonicAccount } from "@maroni/core";
import { PASSWORD_ATTEMPTS_STORAGE_KEY, createPasskeyUnlock } from "@maroni/crypto";
import { NONCE_NAME, PASSKEY_UNLOCK_KEY, WRAPPED_NONCE_KEY } from "@maroni/state";
import { type FakePasskeyAuthenticator, encryptedMnemonic1 } from "@maroni/test-utils";

import { SessionLogin } from "./SessionLogin";
import { act, render, screen, userEvent, waitFor } from "../../testUtils";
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

// The browser's signal API, which tells the passkey manager that a passkey is no longer used.
const signalUnknownCredential = vi.fn();

// A browser with WebAuthn, in a secure context, whose main pointer is a mouse.
const supportPasskeys = () => {
  vi.stubGlobal("PublicKeyCredential", Object.assign(vi.fn(), { signalUnknownCredential }));
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({ matches: query === "(pointer: fine)", media: query }))
  );
  Object.defineProperty(navigator, "credentials", { value: {}, configurable: true });
};

const hasFunction = <TName extends string>(
  value: unknown,
  name: TName
): value is Record<TName, (...args: unknown[]) => unknown> =>
  typeof value === "object" && value !== null && typeof Reflect.get(value, name) === "function";

/**
 * A click the browser itself dispatches, as it does for a person's pointer or key press. jsdom,
 * like a browser, marks every event a script creates as untrusted, user-event's included; its own
 * helper for the events it fires stands in for the person here.
 */
const clickAsPerson = (element: Element) => {
  const load = createRequire(import.meta.url);
  const events: unknown = load("jsdom/lib/jsdom/living/helpers/events.js");
  const utils: unknown = load("jsdom/lib/jsdom/living/generated/utils.js");
  if (!hasFunction(events, "fireAnEvent") || !hasFunction(utils, "implForWrapper")) {
    throw new Error("jsdom no longer has the helpers this test fires a trusted click with.");
  }
  act(() => {
    events.fireAnEvent("click", utils.implForWrapper(element), undefined, {
      bubbles: true,
      cancelable: true,
    });
  });
};

const passkeyButton = () => screen.queryByRole("button", { name: "Unlock with passkey" });
const turnOffButton = () => screen.queryByRole("button", { name: "Turn off passkey unlock" });

const getApi = (): MaroniApi => {
  installMaroniUi(window);
  return Reflect.get(window, "maroniApi") as MaroniApi;
};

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
    expect(turnOffButton()).not.toBeInTheDocument();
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

  it("opens the wallet with the sealed key, as the password would, on the person's click", async () => {
    supportPasskeys();
    await turnOnPasskeyUnlock();
    render(<SessionLogin />);

    clickAsPerson(passkeyButton()!);

    await waitFor(() => expect(openUnlockedWallet).toHaveBeenCalledWith(SESSION_KEY));
    expect(sessionStorage.getItem(NONCE_NAME)).toBe(SESSION_KEY);
    expect(passkeys.calls.get).toHaveLength(1);
    expect(setupPersistence).not.toHaveBeenCalled();
    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBe(ATTEMPTS);
  });

  it("starts no prompt from window.maroniApi or a script's click", async () => {
    supportPasskeys();
    await turnOnPasskeyUnlock();
    render(<SessionLogin />);
    const api = getApi();
    const control = api.list().find(({ label }) => label === "Unlock with passkey");
    // The button is in the catalog like every other control.
    expect(control).toBeDefined();
    const id = control?.id ?? "";

    act(() => {
      expect(api.invoke(id)).toBe(true);
      expect(api.press(id)).toBe(true);
      expect(api.pressKey(id, "Enter")).toBe(true);
      expect(api.pressKey(id, " ")).toBe(true);
    });
    await userEvent.click(passkeyButton()!);
    await act(async () => {
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    });

    expect(passkeys.calls.get).toHaveLength(0);
    expect(passkeyButton()).toBeEnabled();
    expect(openUnlockedWallet).not.toHaveBeenCalled();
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
      render(<SessionLogin />);

      failNext();
      clickAsPerson(passkeyButton()!);

      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(message));
      expect(screen.getByText(message)).toHaveStyle({ color: "var(--maroni-color-error)" });
      expect(screen.getByLabelText("Password")).toHaveFocus();
      expect(screen.getByLabelText("Password")).toBeValid();
      expect(passkeyButton()).toBeEnabled();
      expect(turnOffButton()).toBeVisible();
      expect(openUnlockedWallet).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
      expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBe(ATTEMPTS);
      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).not.toBeNull();
    }
  );

  // A passkey deleted from the passkey manager fails like a cancelled prompt.
  it("lets the person turn it off after a failed prompt, without the password", async () => {
    supportPasskeys();
    await turnOnPasskeyUnlock();
    const user = userEvent.setup();
    render(<SessionLogin />);
    passkeys.failNextWith(new DOMException("No such passkey.", "NotAllowedError"));
    clickAsPerson(passkeyButton()!);
    await waitFor(() => expect(turnOffButton()).toBeVisible());

    await user.click(turnOffButton()!);

    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(passkeyButton()).not.toBeInTheDocument();
    expect(turnOffButton()).not.toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveFocus();
    expect(signalUnknownCredential).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBe(ATTEMPTS);
  });

  it("removes a sealed key that does not open, and the button with it", async () => {
    supportPasskeys();
    await turnOnPasskeyUnlock();
    // The stored wallet was replaced meanwhile, so the seal no longer fits it.
    localStorage.setItem(WRAPPED_NONCE_KEY, "the wrapped key of another wallet");
    render(<SessionLogin />);

    clickAsPerson(passkeyButton()!);

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Passkey unlock no longer works in this browser and is now off. Use your password."
      )
    );
    expect(passkeyButton()).not.toBeInTheDocument();
    expect(turnOffButton()).not.toBeInTheDocument();
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(openUnlockedWallet).not.toHaveBeenCalled();
    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBe(ATTEMPTS);
  });

  it("stays locked when passkey unlock was turned off before the click", async () => {
    supportPasskeys();
    await turnOnPasskeyUnlock();
    render(<SessionLogin />);
    // Another tab turned it off after this lock screen appeared.
    localStorage.removeItem(PASSKEY_UNLOCK_KEY);

    clickAsPerson(passkeyButton()!);

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Passkey unlock was turned off in this browser. Use your password."
      )
    );
    expect(passkeyButton()).not.toBeInTheDocument();
    expect(openUnlockedWallet).not.toHaveBeenCalled();
  });
});

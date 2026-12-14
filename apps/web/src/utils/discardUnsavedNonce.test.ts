import { NONCE_NAME, WRAPPED_NONCE_KEY } from "@maroni/state";

import { discardUnsavedNonce } from "./discardUnsavedNonce";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

it("discards only the new nonce of a setup that saved no accounts", () => {
  localStorage.setItem(WRAPPED_NONCE_KEY, "new wrap");
  sessionStorage.setItem(NONCE_NAME, "session key");
  discardUnsavedNonce("new wrap");
  expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBeNull();
  expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
});

it.each(["maroni:persist:v1:accounts", "persist:accounts"])("keeps a wrap when %s exists", key => {
  localStorage.setItem(WRAPPED_NONCE_KEY, "new wrap");
  localStorage.setItem(key, "saved or unreadable account record");
  discardUnsavedNonce("new wrap");
  expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBe("new wrap");
});

it("keeps existing wallets and a nonce replaced by another tab", () => {
  localStorage.setItem(WRAPPED_NONCE_KEY, "newer wrap");
  discardUnsavedNonce("previous wrap");
  discardUnsavedNonce(null);
  expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBe("newer wrap");
});

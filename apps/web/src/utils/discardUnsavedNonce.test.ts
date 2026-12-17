import { NONCE_NAME, WRAPPED_NONCE_KEY } from "@maroni/state";

import { discardUnsavedNonce } from "./discardUnsavedNonce";

const ROOT = "maroni:persist:v1:root";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

it("discards the new nonce of a setup that saved no accounts, and the root record it encrypted", () => {
  localStorage.setItem(WRAPPED_NONCE_KEY, "new wrap");
  localStorage.setItem(ROOT, "root record encrypted with the new nonce");
  sessionStorage.setItem(NONCE_NAME, "session key");
  discardUnsavedNonce("new wrap");
  expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBeNull();
  expect(localStorage.getItem(ROOT)).toBeNull();
  expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
});

it.each(["maroni:persist:v1:accounts", "persist:accounts"])(
  "keeps a wrap and the root record when %s exists",
  key => {
    localStorage.setItem(WRAPPED_NONCE_KEY, "new wrap");
    localStorage.setItem(ROOT, "saved root record");
    localStorage.setItem(key, "saved or unreadable account record");
    discardUnsavedNonce("new wrap");
    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBe("new wrap");
    expect(localStorage.getItem(ROOT)).toBe("saved root record");
  }
);

it("keeps existing wallets and a nonce replaced by another tab, with their root record", () => {
  localStorage.setItem(WRAPPED_NONCE_KEY, "newer wrap");
  localStorage.setItem(ROOT, "root record of the newer wrap");
  discardUnsavedNonce("previous wrap");
  discardUnsavedNonce(null);
  expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBe("newer wrap");
  expect(localStorage.getItem(ROOT)).toBe("root record of the newer wrap");
});

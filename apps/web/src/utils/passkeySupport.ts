/**
 * Whether this page can use passkeys at all: the browser has WebAuthn and the page is a secure
 * context. It is synchronous and small, because the lock screen asks it on its first render.
 * Whether a passkey here can also do PRF is only known for certain once one is created.
 */
export const canUsePasskeys = (): boolean =>
  "PublicKeyCredential" in window && window.isSecureContext && "credentials" in navigator;

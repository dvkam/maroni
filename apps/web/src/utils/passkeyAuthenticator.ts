import { type PasskeyAuthenticator, PasskeyUnlockError } from "@maroni/crypto";

/**
 * The browser's WebAuthn API, as passkey unlock (packages/crypto/src/vault/passkeyUnlock.ts) asks
 * for it. It only translates: every check of what the passkey answered happens there.
 */

// A copy, so that what the browser handed out is never shared or changed.
const copyBytes = (source: unknown): Uint8Array<ArrayBuffer> | null => {
  if (source instanceof ArrayBuffer) {
    return new Uint8Array(source.slice(0));
  }
  if (ArrayBuffer.isView(source)) {
    const copy = new Uint8Array(source.byteLength);
    copy.set(new Uint8Array(source.buffer, source.byteOffset, source.byteLength));
    return copy;
  }
  return null;
};

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

const prfOf = (credential: PublicKeyCredential) => credential.getClientExtensionResults().prf;

// Browsers that cannot give the authenticator data of a new passkey leave the method out.
const attestedAuthenticatorData = (response: AuthenticatorAttestationResponse) => {
  const read: unknown = Reflect.get(response, "getAuthenticatorData");
  return typeof read === "function" ? copyBytes(read.call(response)) : null;
};

export const browserPasskeyAuthenticator: PasskeyAuthenticator = {
  create: async options => {
    const credential = await navigator.credentials.create({ publicKey: options });
    if (
      !(credential instanceof PublicKeyCredential) ||
      !(credential.response instanceof AuthenticatorAttestationResponse)
    ) {
      throw new PasskeyUnlockError("failed");
    }
    const prf = prfOf(credential);
    return {
      credentialId: copyBytes(credential.rawId) ?? new Uint8Array(0),
      authenticatorData: attestedAuthenticatorData(credential.response),
      prfEnabled: prf?.enabled === true,
      prfFirst: copyBytes(prf?.results?.first),
    };
  },
  get: async options => {
    const credential = await navigator.credentials.get({ publicKey: options });
    if (
      !(credential instanceof PublicKeyCredential) ||
      !(credential.response instanceof AuthenticatorAssertionResponse)
    ) {
      throw new PasskeyUnlockError("failed");
    }
    return {
      credentialId: copyBytes(credential.rawId) ?? new Uint8Array(0),
      authenticatorData: copyBytes(credential.response.authenticatorData) ?? new Uint8Array(0),
      prfFirst: copyBytes(prfOf(credential)?.results?.first),
    };
  },
  // The signal API lets the passkey manager hide or delete a passkey the site no longer uses.
  // Browsers without it keep the passkey, which then opens nothing.
  forget: async credentialId => {
    const signal: unknown = Reflect.get(PublicKeyCredential, "signalUnknownCredential");
    if (typeof signal === "function") {
      await Promise.resolve(
        signal.call(PublicKeyCredential, {
          rpId: window.location.hostname,
          credentialId: toBase64Url(credentialId),
        })
      );
    }
  },
};

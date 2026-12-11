import { CustomError } from "@maroni/utils";

/**
 * Passkey unlock: one secret, sealed so that only a passkey of this browser opens it again.
 *
 * The passkey does not hold the secret. WebAuthn's PRF extension makes the authenticator compute
 * a value from the passkey and a random input (the salt), and it does so only after it has
 * verified the user with a fingerprint, face or device PIN. HKDF-SHA-256 turns that value into an
 * AES-256-GCM key, which seals the secret. What is stored is the sealed secret, the passkey's
 * credential id and the salt; never the PRF value or the key made from it.
 *
 * The associated data of the seal names its purpose and format version, the credential id and
 * salt stored next to it, and a binding the caller passes in, so a sealed value only opens for
 * the passkey, the salt and the binding it was made with.
 *
 * Every WebAuthn call goes through `PasskeyAuthenticator`, which the app gives; nothing here
 * touches the browser's credential API.
 */

const FORMAT_VERSION = 1;
const PURPOSE = "maroni-passkey-unlock";

const SALT_SIZE = 32;
const USER_HANDLE_SIZE = 32;
const CHALLENGE_SIZE = 32;
const IV_SIZE = 12;
const TAG_SIZE = 16;
const PRF_OUTPUT_SIZE = 32;
// A credential id is at most 1023 bytes long (WebAuthn Level 2, "Credential ID").
const MAX_CREDENTIAL_ID_SIZE = 1023;
const PROMPT_TIMEOUT_MS = 120_000;

// Authenticator data starts with the 32-byte hash of the relying party id, then a flags byte.
const FLAGS_OFFSET = 32;
const USER_PRESENT = 0x01;
const USER_VERIFIED = 0x04;

/** What the passkey is called in the passkey manager. It says nothing about the wallet. */
export const PASSKEY_NAME = "Maroni wallet";

/** Why a passkey unlock, or turning it on, did not go through. */
export type PasskeyUnlockFailure =
  /** The prompt was closed, timed out, or the browser refused it. */
  | "cancelled"
  /** The authenticator did not verify the user (fingerprint, face or device PIN). */
  | "notVerified"
  /** The authenticator gave no PRF result. */
  | "noPrf"
  /** The browser or the passkey cannot do this; known for certain only once one is created. */
  | "unsupported"
  /** The stored value does not open: wrong key, changed, or a format this code does not know. */
  | "unreadable"
  /** Anything else the authenticator answered that this code cannot use. */
  | "failed";

const MESSAGES: Readonly<Record<PasskeyUnlockFailure, string>> = {
  cancelled: "The passkey prompt closed before it finished.",
  notVerified: "The passkey did not check your fingerprint, face or device PIN.",
  noPrf: "This passkey cannot unlock Maroni.",
  unsupported: "This browser or passkey cannot unlock Maroni.",
  unreadable: "Passkey unlock could not open the wallet.",
  failed: "The passkey did not answer as expected.",
};

export class PasskeyUnlockError extends CustomError {
  readonly reason: PasskeyUnlockFailure;

  constructor(reason: PasskeyUnlockFailure, cause?: unknown) {
    super(MESSAGES[reason]);
    this.name = "PasskeyUnlockError";
    this.reason = reason;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

/** What the app reads from a newly created passkey. */
export type PasskeyCreation = {
  readonly credentialId: Uint8Array<ArrayBuffer>;
  /** The authenticator data of the attestation; null when the browser does not expose it. */
  readonly authenticatorData: Uint8Array<ArrayBuffer> | null;
  /** Whether the passkey supports the PRF extension. */
  readonly prfEnabled: boolean;
  /** The PRF result, when the authenticator evaluated it while creating the passkey. */
  readonly prfFirst: Uint8Array<ArrayBuffer> | null;
};

/** What the app reads from a passkey's answer to a request. */
export type PasskeyAssertion = {
  readonly credentialId: Uint8Array<ArrayBuffer>;
  readonly authenticatorData: Uint8Array<ArrayBuffer>;
  readonly prfFirst: Uint8Array<ArrayBuffer> | null;
};

/** The WebAuthn calls passkey unlock makes. A rejection is passed on as the browser gave it. */
export type PasskeyAuthenticator = {
  readonly create: (options: PublicKeyCredentialCreationOptions) => Promise<PasskeyCreation>;
  readonly get: (options: PublicKeyCredentialRequestOptions) => Promise<PasskeyAssertion>;
  /**
   * Tells the passkey manager that a passkey is no longer used, where the browser can. Its
   * failure changes nothing here.
   */
  readonly forget?: (credentialId: Uint8Array<ArrayBuffer>) => Promise<void>;
};

const utf8 = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);

const randomBytes = (size: number): Uint8Array<ArrayBuffer> =>
  crypto.getRandomValues(new Uint8Array(size));

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};

const unreadable = () => new PasskeyUnlockError("unreadable");

const fromBase64Url = (text: unknown): Uint8Array<ArrayBuffer> => {
  if (typeof text !== "string" || !/^[A-Za-z0-9_-]+$/.test(text)) {
    throw unreadable();
  }
  let binary: string;
  try {
    binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  } catch {
    throw unreadable();
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
};

const equalBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What is stored, as JSON. Every field but the version is base64url. */
type StoredUnlock = {
  v: typeof FORMAT_VERSION;
  credentialId: string;
  salt: string;
  /** The 12-byte IV followed by the AES-GCM ciphertext and its 16-byte tag. */
  sealed: string;
};

const STORED_FIELDS = ["v", "credentialId", "salt", "sealed"] as const;

type ParsedUnlock = {
  readonly credentialId: Uint8Array<ArrayBuffer>;
  readonly salt: Uint8Array<ArrayBuffer>;
  readonly iv: Uint8Array<ArrayBuffer>;
  readonly ciphertext: Uint8Array<ArrayBuffer>;
  readonly associatedData: Uint8Array<ArrayBuffer>;
};

const associatedData = (credentialId: string, salt: string, binding: string) =>
  utf8(JSON.stringify([PURPOSE, FORMAT_VERSION, credentialId, salt, binding]));

const parseStored = (stored: string, binding: string): ParsedUnlock => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    throw unreadable();
  }
  if (
    !isRecord(parsed) ||
    parsed["v"] !== FORMAT_VERSION ||
    Object.keys(parsed).length !== STORED_FIELDS.length ||
    !STORED_FIELDS.every(field => field in parsed)
  ) {
    throw unreadable();
  }
  const credentialId = fromBase64Url(parsed["credentialId"]);
  const salt = fromBase64Url(parsed["salt"]);
  const sealed = fromBase64Url(parsed["sealed"]);
  if (
    credentialId.length === 0 ||
    credentialId.length > MAX_CREDENTIAL_ID_SIZE ||
    salt.length !== SALT_SIZE ||
    sealed.length <= IV_SIZE + TAG_SIZE
  ) {
    throw unreadable();
  }
  return {
    credentialId,
    salt,
    iv: sealed.slice(0, IV_SIZE),
    ciphertext: sealed.slice(IV_SIZE),
    // Computed from what was read, so a changed id, salt or binding fails to open.
    associatedData: associatedData(toBase64Url(credentialId), toBase64Url(salt), binding),
  };
};

// WebAuthn Level 3 hints, which the DOM types do not have yet. A browser that does not know
// them ignores them.
type WithHints<T> = T & { hints: readonly "client-device"[] };

/** The options of the passkey that is created. Exported for its tests. */
export const passkeyCreationOptions = (
  salt: Uint8Array<ArrayBuffer>,
  userHandle: Uint8Array<ArrayBuffer>,
  challenge: Uint8Array<ArrayBuffer>
): WithHints<PublicKeyCredentialCreationOptions> => ({
  // No id: the relying party is the page's own domain, as the browser fills it in.
  rp: { name: "Maroni" },
  // A random handle and a generic name: the passkey says nothing about the wallet or its owner.
  user: { id: userHandle, name: PASSKEY_NAME, displayName: PASSKEY_NAME },
  // The challenge only matters to a server that checks a signature; nothing here does, since
  // the PRF result is the only thing used. It is random all the same.
  challenge,
  // Ed25519, ES256 and RS256, which between them cover the authenticators in use.
  pubKeyCredParams: [
    { type: "public-key", alg: -8 },
    { type: "public-key", alg: -7 },
    { type: "public-key", alg: -257 },
  ],
  authenticatorSelection: {
    // The credential id is stored and named in each request, so a discoverable passkey is not
    // needed. No attachment is required: a security key that supports PRF works too.
    residentKey: "discouraged",
    requireResidentKey: false,
    userVerification: "required",
  },
  // Browsers that know the hint offer the device's own authenticator first.
  hints: ["client-device"],
  attestation: "none",
  timeout: PROMPT_TIMEOUT_MS,
  extensions: { prf: { eval: { first: salt } } },
});

/** The options of a request to the stored passkey. Exported for its tests. */
export const passkeyRequestOptions = (
  credentialId: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  challenge: Uint8Array<ArrayBuffer>
): WithHints<PublicKeyCredentialRequestOptions> => ({
  challenge,
  allowCredentials: [{ type: "public-key", id: credentialId }],
  userVerification: "required",
  hints: ["client-device"],
  timeout: PROMPT_TIMEOUT_MS,
  extensions: { prf: { eval: { first: salt } } },
});

const errorName = (error: unknown): unknown =>
  typeof error === "object" && error !== null ? Reflect.get(error, "name") : undefined;

// A WebAuthn call. A rejection becomes a `PasskeyUnlockError`; the prompt closing, timing out or
// being refused all end in a NotAllowedError, which the browser does not tell apart on purpose.
const prompt = async <T>(call: () => Promise<T>): Promise<T> => {
  try {
    return await call();
  } catch (error) {
    if (error instanceof PasskeyUnlockError) {
      throw error;
    }
    const name = errorName(error);
    if (name === "NotAllowedError" || name === "AbortError" || name === "TimeoutError") {
      throw new PasskeyUnlockError("cancelled", error);
    }
    if (name === "NotSupportedError") {
      throw new PasskeyUnlockError("unsupported", error);
    }
    throw new PasskeyUnlockError("failed", error);
  }
};

// The user was present and verified: a tap alone is not enough.
const isUserVerified = (authenticatorData: Uint8Array | null): boolean => {
  const flags = authenticatorData?.[FLAGS_OFFSET];
  const required = USER_PRESENT | USER_VERIFIED;
  return flags !== undefined && (flags & required) === required;
};

const checkedPrfOutput = (prfFirst: Uint8Array<ArrayBuffer> | null): Uint8Array<ArrayBuffer> => {
  if (prfFirst?.length !== PRF_OUTPUT_SIZE) {
    throw new PasskeyUnlockError("noPrf");
  }
  return prfFirst;
};

// Asks the stored passkey for its PRF result with `salt`, after it has verified the user.
const evaluatePrf = async (
  authenticator: PasskeyAuthenticator,
  credentialId: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> => {
  const assertion = await prompt(async () =>
    authenticator.get(passkeyRequestOptions(credentialId, salt, randomBytes(CHALLENGE_SIZE)))
  );
  if (!equalBytes(assertion.credentialId, credentialId)) {
    throw new PasskeyUnlockError("failed");
  }
  if (!isUserVerified(assertion.authenticatorData)) {
    throw new PasskeyUnlockError("notVerified");
  }
  return checkedPrfOutput(assertion.prfFirst);
};

const deriveSealingKey = async (
  prfOutput: Uint8Array<ArrayBuffer>,
  usages: KeyUsage[]
): Promise<CryptoKey> => {
  const material = await crypto.subtle.importKey("raw", prfOutput, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      // The PRF result is already uniformly random; the info names what the key is for.
      salt: new Uint8Array(0),
      info: utf8(`${PURPOSE}:v${FORMAT_VERSION}:aes-256-gcm`),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    usages
  );
};

const openSealed = async (
  key: CryptoKey,
  { iv, ciphertext, associatedData: additionalData }: Omit<ParsedUnlock, "credentialId" | "salt">
): Promise<string> => {
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData },
      key,
      ciphertext
    );
    return new TextDecoder("utf-8", { fatal: true }).decode(plaintext);
  } catch {
    throw unreadable();
  }
};

// Telling the passkey manager is a courtesy: nothing depends on it, so it is neither awaited
// nor allowed to fail.
const forgetQuietly = (
  authenticator: PasskeyAuthenticator,
  credentialId: Uint8Array<ArrayBuffer>
): void => {
  try {
    void authenticator.forget?.(credentialId).catch(() => undefined);
  } catch {
    // Nothing to do: the passkey stays in the passkey manager.
  }
};

/**
 * Creates a passkey and seals `secret` with it. Returns what to store; it holds the sealed
 * secret, the credential id and the salt, and nothing else.
 *
 * `binding` is part of the seal's associated data and must be passed again to open it. Each call
 * creates a new passkey with a new random user handle and salt. Throws a `PasskeyUnlockError`
 * when the passkey did not verify the user or has no PRF result; a passkey that was created
 * anyway is reported to `authenticator.forget`.
 */
export const createPasskeyUnlock = async ({
  authenticator,
  secret,
  binding,
}: {
  authenticator: PasskeyAuthenticator;
  secret: string;
  binding: string;
}): Promise<string> => {
  const salt = randomBytes(SALT_SIZE);
  const created = await prompt(async () =>
    authenticator.create(
      passkeyCreationOptions(salt, randomBytes(USER_HANDLE_SIZE), randomBytes(CHALLENGE_SIZE))
    )
  );
  let prfOutput: Uint8Array<ArrayBuffer> | undefined;
  try {
    const idSize = created.credentialId.length;
    if (idSize === 0 || idSize > MAX_CREDENTIAL_ID_SIZE) {
      throw new PasskeyUnlockError("failed");
    }
    if (!isUserVerified(created.authenticatorData)) {
      throw new PasskeyUnlockError("notVerified");
    }
    if (created.prfFirst !== null) {
      prfOutput = checkedPrfOutput(created.prfFirst);
    } else if (created.prfEnabled) {
      // Some authenticators enable PRF when they create a passkey but evaluate it only when it
      // is used, which takes a second prompt.
      prfOutput = await evaluatePrf(authenticator, created.credentialId, salt);
    } else {
      throw new PasskeyUnlockError("unsupported");
    }

    const credentialId = toBase64Url(created.credentialId);
    const saltText = toBase64Url(salt);
    const iv = randomBytes(IV_SIZE);
    const additionalData = associatedData(credentialId, saltText, binding);
    const key = await deriveSealingKey(prfOutput, ["encrypt", "decrypt"]);
    const ciphertext = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, key, utf8(secret))
    );
    if ((await openSealed(key, { iv, ciphertext, associatedData: additionalData })) !== secret) {
      throw new PasskeyUnlockError("failed");
    }

    const sealed = new Uint8Array(IV_SIZE + ciphertext.length);
    sealed.set(iv);
    sealed.set(ciphertext, IV_SIZE);
    const stored: StoredUnlock = {
      v: FORMAT_VERSION,
      credentialId,
      salt: saltText,
      sealed: toBase64Url(sealed),
    };
    return JSON.stringify(stored);
  } catch (error) {
    forgetQuietly(authenticator, created.credentialId);
    throw error;
  } finally {
    prfOutput?.fill(0);
  }
};

/**
 * Opens a value `createPasskeyUnlock` stored, with the same `binding`, after the passkey has
 * verified the user. A `PasskeyUnlockError` with the reason "unreadable" means the stored value
 * will never open: the caller removes it.
 */
export const openPasskeyUnlock = async ({
  authenticator,
  stored,
  binding,
}: {
  authenticator: PasskeyAuthenticator;
  stored: string;
  binding: string;
}): Promise<string> => {
  const parsed = parseStored(stored, binding);
  const prfOutput = await evaluatePrf(authenticator, parsed.credentialId, parsed.salt);
  try {
    const key = await deriveSealingKey(prfOutput, ["decrypt"]);
    return await openSealed(key, parsed);
  } finally {
    prfOutput.fill(0);
  }
};

/**
 * The credential id of a stored value, for telling the passkey manager that it is no longer
 * used. Null when the value cannot be read.
 */
export const passkeyUnlockCredentialId = (stored: string): Uint8Array<ArrayBuffer> | null => {
  try {
    return parseStored(stored, "").credentialId;
  } catch {
    return null;
  }
};

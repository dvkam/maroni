/**
 * An authenticator for tests of passkey unlock, shaped like `PasskeyAuthenticator` in
 * @maroni/crypto. It keeps its passkeys in memory and computes the PRF result as an HMAC-SHA-256
 * of the request's salt under a random secret per passkey, so the same passkey and salt always
 * give the same result and another passkey or salt a different one.
 */

export type FakePasskeySettings = {
  /** Whether its answers say that it verified the user (the UV flag). */
  verifiesUser: boolean;
  /** Whether it supports the PRF extension at all. */
  prf: boolean;
  /** Whether it evaluates PRF while creating a passkey, or only when the passkey is used. */
  prfOnCreate: boolean;
};

const AUTHENTICATOR_DATA_SIZE = 37;
const FLAGS_OFFSET = 32;
const USER_PRESENT = 0x01;
const USER_VERIFIED = 0x04;

const bytesOf = (source: BufferSource): Uint8Array<ArrayBuffer> =>
  ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength))
    : new Uint8Array(source.slice(0));

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");

const prfResult = async (secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>) => {
  const key = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, salt));
};

const prfSaltOf = (extensions: AuthenticationExtensionsClientInputs | undefined) => {
  const first = extensions?.prf?.eval?.first;
  return first === undefined ? null : bytesOf(first);
};

export const createFakePasskeyAuthenticator = (initial: Partial<FakePasskeySettings> = {}) => {
  const settings: FakePasskeySettings = {
    verifiesUser: true,
    prf: true,
    prfOnCreate: true,
    ...initial,
  };
  const secrets = new Map<string, Uint8Array<ArrayBuffer>>();
  const calls = {
    create: [] as PublicKeyCredentialCreationOptions[],
    get: [] as PublicKeyCredentialRequestOptions[],
    forget: [] as Uint8Array[],
  };
  let nextFailure: Error | undefined;

  const authenticatorData = () => {
    const data = new Uint8Array(AUTHENTICATOR_DATA_SIZE);
    data[FLAGS_OFFSET] = USER_PRESENT | (settings.verifiesUser ? USER_VERIFIED : 0);
    return data;
  };

  const failIfAsked = () => {
    if (nextFailure !== undefined) {
      const failure = nextFailure;
      nextFailure = undefined;
      throw failure;
    }
  };

  return {
    settings,
    calls,
    /** The passkeys it holds. */
    count: () => secrets.size,
    /** Makes its next prompt end with `error`, as a browser rejects a cancelled prompt. */
    failNextWith: (error: Error) => {
      nextFailure = error;
    },
    create: async (options: PublicKeyCredentialCreationOptions) => {
      calls.create.push(options);
      failIfAsked();
      const credentialId = crypto.getRandomValues(new Uint8Array(16));
      const secret = crypto.getRandomValues(new Uint8Array(32));
      secrets.set(hex(credentialId), secret);
      const salt = prfSaltOf(options.extensions);
      return {
        credentialId,
        authenticatorData: authenticatorData(),
        prfEnabled: settings.prf,
        prfFirst:
          settings.prf && settings.prfOnCreate && salt !== null
            ? await prfResult(secret, salt)
            : null,
      };
    },
    get: async (options: PublicKeyCredentialRequestOptions) => {
      calls.get.push(options);
      failIfAsked();
      const allowed = options.allowCredentials?.[0];
      const credentialId = allowed === undefined ? null : bytesOf(allowed.id);
      const secret = credentialId === null ? undefined : secrets.get(hex(credentialId));
      if (credentialId === null || secret === undefined) {
        throw new DOMException("No such passkey.", "NotAllowedError");
      }
      const salt = prfSaltOf(options.extensions);
      return {
        credentialId,
        authenticatorData: authenticatorData(),
        prfFirst: settings.prf && salt !== null ? await prfResult(secret, salt) : null,
      };
    },
    forget: async (credentialId: Uint8Array) => {
      calls.forget.push(credentialId);
      secrets.delete(hex(credentialId));
      return Promise.resolve();
    },
  };
};

export type FakePasskeyAuthenticator = ReturnType<typeof createFakePasskeyAuthenticator>;

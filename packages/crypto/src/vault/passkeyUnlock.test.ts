import { createFakePasskeyAuthenticator } from "@maroni/test-utils";

import {
  PASSKEY_NAME,
  type PasskeyAuthenticator,
  PasskeyUnlockError,
  createPasskeyUnlock,
  openPasskeyUnlock,
  passkeyUnlockCredentialId,
} from "./passkeyUnlock";

const SECRET = "a3f1c0de".repeat(8);
const BINDING = '{"v":1,"alg":"hkdf-aes-gcm","salt":"…","iv":"…","ct":"…"}';

const base64UrlBytes = (text: string) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0));

const bytesOf = (source: BufferSource | undefined) =>
  source === undefined
    ? new Uint8Array()
    : ArrayBuffer.isView(source)
      ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
      : new Uint8Array(source);

const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16)).join(",");

const failureOf = async (promise: Promise<unknown>) => {
  const error: unknown = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown
  );
  expect(error).toBeInstanceOf(PasskeyUnlockError);
  return error instanceof PasskeyUnlockError ? error.reason : undefined;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const enable = async (authenticator: PasskeyAuthenticator, binding = BINDING) =>
  createPasskeyUnlock({ authenticator, secret: SECRET, binding });

const open = async (authenticator: PasskeyAuthenticator, stored: string, binding = BINDING) =>
  openPasskeyUnlock({ authenticator, stored, binding });

const parse = (stored: string): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(stored);
  if (!isRecord(parsed)) {
    throw new Error("The stored value is not an object.");
  }
  return parsed;
};

type StoredRecord = Record<string, unknown>;

const tamper = (stored: string, change: (record: StoredRecord) => void) => {
  const record = parse(stored);
  change(record);
  return JSON.stringify(record);
};

const flipLastByte = (field: string) => (record: StoredRecord) => {
  const bytes = base64UrlBytes(String(record[field]));
  bytes[bytes.length - 1] = (bytes.at(-1) ?? 0) ^ 1;
  record[field] = btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
};

const setField = (field: string, value: unknown) => (record: StoredRecord) => {
  record[field] = value;
};

const dropField = (field: string) => (record: StoredRecord) => {
  delete record[field];
};

describe("passkey unlock", () => {
  describe("sealing and opening", () => {
    it("opens what it sealed, with the passkey that sealed it", async () => {
      const authenticator = createFakePasskeyAuthenticator();

      const stored = await enable(authenticator);

      await expect(open(authenticator, stored)).resolves.toBe(SECRET);
      expect(authenticator.calls.create).toHaveLength(1);
      expect(authenticator.calls.get).toHaveLength(1);
    });

    it("asks a passkey that evaluates PRF only when used for it once more while turning on", async () => {
      const authenticator = createFakePasskeyAuthenticator({ prfOnCreate: false });

      const stored = await enable(authenticator);

      expect(authenticator.calls.get).toHaveLength(1);
      await expect(open(authenticator, stored)).resolves.toBe(SECRET);
    });

    it("does not open with another passkey's result or another binding", async () => {
      const authenticator = createFakePasskeyAuthenticator();
      const first = parse(await enable(authenticator));
      const second = parse(await enable(authenticator));
      // The first value, pointed at the second passkey and its salt.
      const swapped = JSON.stringify({
        ...first,
        credentialId: second["credentialId"],
        salt: second["salt"],
      });

      expect(await failureOf(open(authenticator, swapped))).toBe("unreadable");
      expect(await failureOf(open(authenticator, JSON.stringify(first), "another wallet"))).toBe(
        "unreadable"
      );
    });
  });

  describe("what is stored", () => {
    it("is the sealed secret, the credential id and the salt, and nothing else", async () => {
      const authenticator = createFakePasskeyAuthenticator();
      const prfResults: Uint8Array[] = [];
      const recording: PasskeyAuthenticator = {
        ...authenticator,
        create: async options => {
          const created = await authenticator.create(options);
          if (created.prfFirst !== null) {
            prfResults.push(created.prfFirst.slice());
          }
          return created;
        },
      };

      const stored = await enable(recording);
      const record = parse(stored);

      expect(Object.keys(record).toSorted()).toEqual(["credentialId", "salt", "sealed", "v"]);
      expect(record["v"]).toBe(1);
      expect(base64UrlBytes(String(record["salt"]))).toHaveLength(32);
      expect(base64UrlBytes(String(record["credentialId"]))).toHaveLength(16);
      // 12 bytes of IV, the 64 characters of the secret, and the 16-byte tag.
      expect(base64UrlBytes(String(record["sealed"]))).toHaveLength(12 + SECRET.length + 16);
      expect(stored).not.toContain(SECRET);
      expect(stored).not.toContain(BINDING);
      expect(prfResults).toHaveLength(1);
      const prfResult = hex(prfResults[0] ?? new Uint8Array());
      for (const field of ["salt", "sealed", "credentialId"]) {
        expect(hex(base64UrlBytes(String(record[field])))).not.toContain(prfResult);
      }
    });

    it("uses a new salt and user handle for every passkey", async () => {
      const authenticator = createFakePasskeyAuthenticator();

      const salts = [parse(await enable(authenticator)), parse(await enable(authenticator))].map(
        record => record["salt"]
      );
      const handles = authenticator.calls.create.map(options => hex(bytesOf(options.user.id)));

      expect(salts[0]).not.toBe(salts[1]);
      expect(handles[0]).not.toBe(handles[1]);
    });

    it("reads the credential id back for the passkey manager", async () => {
      const authenticator = createFakePasskeyAuthenticator();
      const stored = await enable(authenticator);

      expect(passkeyUnlockCredentialId(stored)).toEqual(
        base64UrlBytes(String(parse(stored)["credentialId"]))
      );
      expect(passkeyUnlockCredentialId("not json")).toBeNull();
    });
  });

  describe("the passkey it asks for", () => {
    it("says nothing about the user and requires user verification", async () => {
      const authenticator = createFakePasskeyAuthenticator();

      await enable(authenticator);

      const [options] = authenticator.calls.create;
      expect(options?.rp).toEqual({ name: "Maroni" });
      expect(options?.user.name).toBe(PASSKEY_NAME);
      expect(options?.user.displayName).toBe(PASSKEY_NAME);
      expect(bytesOf(options?.user.id)).toHaveLength(32);
      expect(options?.authenticatorSelection).toEqual({
        residentKey: "discouraged",
        requireResidentKey: false,
        userVerification: "required",
      });
      expect(options?.attestation).toBe("none");
      expect(options?.excludeCredentials).toBeUndefined();
      expect(bytesOf(options?.extensions?.prf?.eval?.first)).toHaveLength(32);
    });

    it("names the stored passkey and requires user verification on every use", async () => {
      const authenticator = createFakePasskeyAuthenticator();
      const stored = await enable(authenticator);

      await open(authenticator, stored);

      const [request] = authenticator.calls.get;
      const record = parse(stored);
      expect(request?.userVerification).toBe("required");
      expect(request?.rpId).toBeUndefined();
      expect(request?.allowCredentials?.map(credential => bytesOf(credential.id))).toEqual([
        base64UrlBytes(String(record["credentialId"])),
      ]);
      expect(bytesOf(request?.extensions?.prf?.eval?.first)).toEqual(
        base64UrlBytes(String(record["salt"]))
      );
    });
  });

  describe("refusals", () => {
    it("stores nothing for a passkey that did not verify the user", async () => {
      const authenticator = createFakePasskeyAuthenticator({ verifiesUser: false });

      expect(await failureOf(enable(authenticator))).toBe("notVerified");
      // The passkey that was created anyway is reported as unused.
      expect(authenticator.calls.forget).toHaveLength(1);
    });

    it("does not open when the passkey did not verify the user", async () => {
      const authenticator = createFakePasskeyAuthenticator();
      const stored = await enable(authenticator);
      authenticator.settings.verifiesUser = false;

      expect(await failureOf(open(authenticator, stored))).toBe("notVerified");
    });

    it("stores nothing for a passkey without PRF, and calls it unsupported", async () => {
      const authenticator = createFakePasskeyAuthenticator({ prf: false });

      expect(await failureOf(enable(authenticator))).toBe("unsupported");
      expect(authenticator.calls.forget).toHaveLength(1);
    });

    it("does not open without a PRF result", async () => {
      const authenticator = createFakePasskeyAuthenticator();
      const stored = await enable(authenticator);
      authenticator.settings.prf = false;

      expect(await failureOf(open(authenticator, stored))).toBe("noPrf");
    });

    it("reports a closed or timed-out prompt as cancelled", async () => {
      const authenticator = createFakePasskeyAuthenticator();
      const stored = await enable(authenticator);
      authenticator.failNextWith(new DOMException("The operation timed out.", "NotAllowedError"));

      expect(await failureOf(open(authenticator, stored))).toBe("cancelled");
      await expect(open(authenticator, stored)).resolves.toBe(SECRET);
    });
  });

  describe("a stored value that does not open", () => {
    it.each([
      ["a changed ciphertext", flipLastByte("sealed")],
      ["a changed salt", flipLastByte("salt")],
    ])("is unreadable after %s, without unlocking", async (_name, change) => {
      const authenticator = createFakePasskeyAuthenticator();
      const stored = tamper(await enable(authenticator), change);

      expect(await failureOf(open(authenticator, stored))).toBe("unreadable");
    });

    it.each([
      ["an unknown version", setField("v", 2)],
      ["an extra field", setField("prf", "AAAA")],
      ["a missing salt", dropField("salt")],
      ["a short sealed value", setField("sealed", "AAAA")],
    ])("is unreadable with %s, before any prompt", async (_name, change) => {
      const authenticator = createFakePasskeyAuthenticator();
      const stored = tamper(await enable(authenticator), change);

      expect(await failureOf(open(authenticator, stored))).toBe("unreadable");
      expect(authenticator.calls.get).toHaveLength(0);
    });

    it.each(["", "not json", "null", "[]", '{"v":1}'])(
      "is unreadable for %j, before any prompt",
      async stored => {
        const authenticator = createFakePasskeyAuthenticator();

        expect(await failureOf(open(authenticator, stored))).toBe("unreadable");
        expect(authenticator.calls.get).toHaveLength(0);
      }
    );
  });
});

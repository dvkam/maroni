import { buf2hex } from "@taquito/utils";
import { CustomError } from "@maroni/utils";

import { AES_MODE } from "./AES_MODE";
import { IV_SIZE, SALT_SIZE, TAG_SIZE } from "./aesParameters";
import { DECRYPTION_ERROR } from "./decryptionError";
import { checkKeyDerivationIterations, readEncryptedData } from "./encryptedDataChecks";
import { PASSWORD_KEY_DERIVATION, derivePasswordBasedKeyV2 } from "./KDF";
import { type IteratedEncryptedData } from "./types";

// A module of its own, apart from ./AES.ts, so that an app bundles it only where it is used.

const utf8Bytes = (text: string) => new Uint8Array(Buffer.from(text, "utf-8"));

/**
 * Encrypts like `encrypt` (./AES.ts), and binds `associatedData` to the result: it decrypts only
 * with the same associated data. That data is authenticated, not encrypted, and is not part of
 * the result; whoever decrypts must know it. The result names the iteration count its key was
 * derived in.
 */
export const encryptWithAssociatedData = async (
  data: string,
  password: string,
  associatedData: string
): Promise<IteratedEncryptedData> => {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_SIZE));
  const derivedKey = await derivePasswordBasedKeyV2(password, salt);
  const iv = crypto.getRandomValues(new Uint8Array(IV_SIZE));
  const encrypted = await crypto.subtle.encrypt(
    { name: AES_MODE, iv, additionalData: utf8Bytes(associatedData) },
    derivedKey,
    Buffer.from(data, "utf-8")
  );

  return {
    iterations: PASSWORD_KEY_DERIVATION.iterations,
    iv: buf2hex(Buffer.from(iv)),
    salt: buf2hex(Buffer.from(salt)),
    data: buf2hex(Buffer.from(encrypted)),
  };
};

/**
 * Decrypts what `encryptWithAssociatedData` made. Data in a form it does not read (fields that
 * are not hex of the right size, iterations outside MIN_KEY_DERIVATION_ITERATIONS to
 * MAX_KEY_DERIVATION_ITERATIONS) ends in an
 * `UnreadableEncryptedDataError` before the password is tried. A wrong password, other associated
 * data or changed bytes end in `DECRYPTION_ERROR`, as in `decrypt`; AES-GCM cannot tell them
 * apart. Like `decrypt`, it keeps no count of wrong passwords.
 */
export const decryptWithAssociatedData = async (
  data: IteratedEncryptedData,
  password: string,
  associatedData: string
): Promise<string> => {
  const { iv, salt, ciphertext } = readEncryptedData(data, {
    iv: IV_SIZE,
    salt: SALT_SIZE,
    tag: TAG_SIZE,
  });
  const iterations = checkKeyDerivationIterations(data.iterations);
  try {
    const derivedKey = await derivePasswordBasedKeyV2(password, salt, iterations);
    const decrypted = await crypto.subtle.decrypt(
      { name: AES_MODE, iv, additionalData: utf8Bytes(associatedData) },
      derivedKey,
      ciphertext
    );
    return Buffer.from(decrypted).toString("utf-8");
  } catch {
    throw new CustomError(DECRYPTION_ERROR);
  }
};

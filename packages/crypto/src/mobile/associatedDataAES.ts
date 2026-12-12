import { buf2hex } from "@taquito/utils";
import { CustomError } from "@maroni/utils";
import crypto from "react-native-quick-crypto";

import { AES_MODE } from "../AES_MODE";
import { IV_SIZE, SALT_SIZE, TAG_SIZE } from "../aesParameters";
import { DECRYPTION_ERROR } from "../decryptionError";
import { checkKeyDerivationIterations, readEncryptedData } from "../encryptedDataChecks";
import { PASSWORD_KEY_DERIVATION, derivePasswordBasedKeyV2 } from "./KDF";
import { type IteratedEncryptedData } from "../types";

const utf8Bytes = (text: string) => new Uint8Array(Buffer.from(text, "utf-8"));

/** As in ../associatedDataAES.ts. */
export const encryptWithAssociatedData = async (
  data: string,
  password: string,
  associatedData: string
): Promise<IteratedEncryptedData> => {
  const salt = new Uint8Array(SALT_SIZE);
  crypto.getRandomValues(salt);
  const derivedKey = await derivePasswordBasedKeyV2(password, salt);
  const iv = new Uint8Array(IV_SIZE);
  crypto.getRandomValues(iv);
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

/** As in ../associatedDataAES.ts. */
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
  const iterations = checkKeyDerivationIterations(
    data.iterations,
    PASSWORD_KEY_DERIVATION.iterations
  );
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

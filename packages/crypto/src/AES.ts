import { buf2hex, hex2Bytes } from "@taquito/utils";
import { CustomError } from "@maroni/utils";

import { AES_MODE } from "./AES_MODE";
import { IV_SIZE, SALT_SIZE } from "./aesParameters";
import { DECRYPTION_ERROR } from "./decryptionError";
import { derivePasswordBasedKeyV1, derivePasswordBasedKeyV2 } from "./KDF";
import { type EncryptedData } from "./types";

export const encrypt = async (data: string, password: string): Promise<EncryptedData> => {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_SIZE));
  const derivedKey = await derivePasswordBasedKeyV2(password, salt);
  const iv = crypto.getRandomValues(new Uint8Array(IV_SIZE));
  const encrypted = await crypto.subtle.encrypt(
    {
      name: AES_MODE,
      iv,
    },
    derivedKey,
    Buffer.from(data, "utf-8")
  );

  return {
    iv: buf2hex(Buffer.from(iv)),
    salt: buf2hex(Buffer.from(salt)),
    data: buf2hex(Buffer.from(encrypted)),
  };
};

type DecryptMode = "V1" | "V2";

/**
 * Decrypts with the password, and does nothing else: it keeps no count of wrong passwords.
 * Limiting attempts is the job of whoever asks the user for the password (`withAttemptLimit`).
 */
export const decrypt = async (
  data: EncryptedData,
  password: string,
  mode: DecryptMode = "V2"
): Promise<string> => {
  const { iv, salt, data: encrypted } = data;
  try {
    const derivedKey =
      mode === "V2"
        ? await derivePasswordBasedKeyV2(password, hex2Bytes(salt))
        : await derivePasswordBasedKeyV1(password, hex2Bytes(salt));
    const decrypted = await crypto.subtle.decrypt(
      {
        name: AES_MODE,
        iv: new Uint8Array(hex2Bytes(iv)),
      },
      derivedKey,
      new Uint8Array(hex2Bytes(encrypted))
    );
    return Buffer.from(decrypted).toString("utf-8");
  } catch {
    throw new CustomError(DECRYPTION_ERROR);
  }
};

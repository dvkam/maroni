// Holds the failed-attempt counter and lockout time, so the lockout survives an app restart.
// Imported, not read from a global: nothing has to remember to install it before decrypt runs.
// The native module itself is linked by the host app (apps/mobile depends on it).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { buf2hex, hex2Bytes } from "@taquito/utils";
import { CustomError } from "@maroni/utils";
import { differenceInMinutes } from "date-fns";
import crypto from "react-native-quick-crypto";

import { AES_MODE } from "../AES_MODE";
import { derivePasswordBasedKeyV1, derivePasswordBasedKeyV2 } from "./KDF";
import { type EncryptedData } from "../types";

// NIST recommends a salt size of at least 128 bits (16 bytes)
// https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-132.pdf
const SALT_SIZE = 32;

// 12 bytes recommended for iv https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams
// IV should never be reused with the same key
const IV_SIZE = 12;
export const encrypt = async (data: string, password: string): Promise<EncryptedData> => {
  const salt = new Uint8Array(SALT_SIZE);
  crypto.getRandomValues(salt);
  const derivedKey = await derivePasswordBasedKeyV2(password, salt);
  const iv = new Uint8Array(IV_SIZE);
  crypto.getRandomValues(iv);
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

export const TOO_MANY_ATTEMPTS_ERROR =
  "Too many unsuccessful attempts. Please wait a few minutes before trying again.";

export const decrypt = async (
  data: EncryptedData,
  password: string,
  mode: DecryptMode = "V2"
): Promise<string> => {
  const { iv, salt, data: encrypted } = data;
  try {
    if ((await getAttemptsCount()) >= 3) {
      const minutesSinceLastAttempt = differenceInMinutes(
        new Date(),
        new Date((await AsyncStorage.getItem("failedDecryptTime"))!)
      );
      if (minutesSinceLastAttempt < 5) {
        throw new CustomError(TOO_MANY_ATTEMPTS_ERROR);
      }
    }
    const derivedKey =
      mode === "V2"
        ? await derivePasswordBasedKeyV2(password, hex2Bytes(salt))
        : await derivePasswordBasedKeyV1(password, hex2Bytes(salt));
    const decrypted = await crypto.subtle.decrypt(
      {
        name: AES_MODE,
        iv: hex2Bytes(iv),
      },
      derivedKey,
      hex2Bytes(encrypted)
    );
    await setAttemptsCount(0);
    await AsyncStorage.removeItem("failedDecryptTime");
    return Buffer.from(decrypted).toString("utf-8");
  } catch (err: unknown) {
    if (err instanceof Error && err.message === TOO_MANY_ATTEMPTS_ERROR) {
      throw err;
    }
    await setAttemptsCount((await getAttemptsCount()) + 1);
    await AsyncStorage.setItem("failedDecryptTime", new Date().toISOString());
    throw new CustomError("Error decrypting data: Invalid password");
  }
};

const getAttemptsCount = async () => Number((await AsyncStorage.getItem("passwordAttempts")) ?? 0);
const setAttemptsCount = async (count: number) =>
  AsyncStorage.setItem("passwordAttempts", String(count));

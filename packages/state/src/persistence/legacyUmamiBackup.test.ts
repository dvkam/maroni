import { createHash } from "node:crypto";

import { decryptLegacyAes, md5 } from "./legacyUmamiBackup";

const hex = (bytes: Uint8Array) =>
  Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

const md5Hex = (text: string) => hex(md5(new TextEncoder().encode(text)));

// Produced once with crypto-js 4.2.0: `AES.encrypt(plaintext, passphrase).toString()`.
// They are fixed strings so this test keeps proving compatibility after crypto-js is gone.
const NONCE = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
const VECTORS = [
  {
    name: "a nonce wrapped with a password",
    plaintext: NONCE,
    passphrase: "Password123!@#",
    ciphertext:
      "U2FsdGVkX19XtkGEcVsiNnHIinLXV5gIN2HG6r34YEfa5PNi2MOka65tcuandM/QZDBjs7161z5Ea77t1VD3uNN1SIX6trznd/I1Ae47NLWg0Fq7ZDAFuWjSgaWwM5Aj",
  },
  {
    name: "a state slice keyed by a nonce",
    plaintext: '{"tz1abc":{"name":"Alice ✓","pkh":"tz1abc"},"n":[1,2,3]}',
    passphrase: NONCE,
    ciphertext:
      "U2FsdGVkX1/A8DfAm4WTIQi6//Kb22CXkTjiP7wDKgSHl7NVtULP1I4oZPyyrFx1qWgk0SES5Pom4666Krx204BhPv1r+tXSa2javjdn6GA=",
  },
  {
    name: "text that fills exactly one cipher block",
    plaintext: "0123456789abcdef",
    passphrase: "k",
    ciphertext: "U2FsdGVkX1+2kVvTrwfgbrj91XpEgk6HoLUmVdacv8FAwgC5z4JHLeUiRZEuoTLz",
  },
  {
    name: "a passphrase outside ASCII",
    plaintext: '{"ok":true}',
    passphrase: "pässwörd ✓ 密码",
    ciphertext: "U2FsdGVkX1+uztxG3oY+ILRYt0hX1X2gkwSe7FD6Zfk=",
  },
] as const;

describe("md5", () => {
  it.each([
    ["", "d41d8cd98f00b204e9800998ecf8427e"],
    ["a", "0cc175b9c0f1b6a831c399e269772661"],
    ["abc", "900150983cd24fb0d6963f7d28e17f72"],
    ["message digest", "f96b697d7cb7938d525a2f31aaf161d0"],
    ["abcdefghijklmnopqrstuvwxyz", "c3fcd3d76192e4007dfb496cca67e13b"],
    [
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
      "d174ab98d277d9f5a5611c2c9f419d9f",
    ],
    ["1234567890".repeat(8), "57edf4a22be3c955ac49da2e2107b67a"],
  ])("matches the RFC 1321 test vector for %j", (input, expected) => {
    expect(md5Hex(input)).toBe(expected);
  });

  it("matches the platform MD5 for every length around the padding boundaries", () => {
    for (let length = 0; length <= 200; length++) {
      const input = Uint8Array.from({ length }, (_, index) => (index * 31 + length) & 0xff);
      expect(hex(md5(input))).toBe(createHash("md5").update(input).digest("hex"));
    }
  });
});

describe("decryptLegacyAes", () => {
  it.each(VECTORS)("decrypts $name", async ({ plaintext, passphrase, ciphertext }) => {
    await expect(decryptLegacyAes(ciphertext, passphrase)).resolves.toBe(plaintext);
  });

  it("returns null for a wrong passphrase", async () => {
    // A wrong key fails the padding or the UTF-8 check for each of these fixed inputs.
    for (const { ciphertext } of VECTORS) {
      await expect(decryptLegacyAes(ciphertext, "not the passphrase")).resolves.toBeNull();
    }
  });

  it.each([
    ["an empty string", ""],
    ["text that is not base64", "not base64 at all!"],
    ["base64 without the salt header", btoa("plain text that is long enough to hold a header")],
    ["a header with no ciphertext", btoa("Salted__12345678")],
    ["ciphertext that is not a whole number of blocks", btoa("Salted__12345678" + "x".repeat(17))],
    ["one of the new envelopes", '{"v":1,"alg":"hkdf-aes-gcm","salt":"","iv":"","ct":""}'],
  ])("returns null for %s", async (_name, input) => {
    await expect(decryptLegacyAes(input, "Password123!@#")).resolves.toBeNull();
  });
});

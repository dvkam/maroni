// The sizes the AES-GCM encryption of both entry points uses. Not exported from the package.

// NIST recommends a salt size of at least 128 bits (16 bytes)
// https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-132.pdf
export const SALT_SIZE = 32;

// 12 bytes recommended for iv https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams
// IV should never be reused with the same key
export const IV_SIZE = 12;

// AES-GCM's authentication tag, at its default length of 128 bits.
export const TAG_SIZE = 16;

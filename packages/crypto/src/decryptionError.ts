/** What `decrypt` throws when the password does not fit the data. */
export const DECRYPTION_ERROR = "Error decrypting data: Invalid password";

/**
 * True for that error, also after it has been wrapped in another error with the same message.
 * AES-GCM cannot tell a wrong password from damaged data, so both end up here.
 */
export const isDecryptionError = (error: unknown): boolean =>
  error instanceof Error && error.message === DECRYPTION_ERROR;

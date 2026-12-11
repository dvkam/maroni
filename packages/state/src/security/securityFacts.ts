import { AES_MODE, ATTEMPT_WAITS, PASSWORD_KEY_DERIVATION } from "@maroni/crypto";

/**
 * What the web and desktop Security panels say where the two apps work the same way. Each app
 * adds the statements that are true only for itself (see their Security panels).
 *
 * Every statement must stay true of the code it describes: the encryption of seed phrases and
 * secret keys (packages/crypto/src/AES.ts, KDF.ts), the wrong-password waits
 * (packages/crypto/src/vault/attemptLimiter.ts, ../utils/passwordAttempts.ts), the signers
 * (../hooks/getAccountData.ts, @maroni/social-auth) and the password change
 * (../thunks/changeMnemonicPassword.ts). Numbers are read from the code, never typed here.
 */

/** One statement: a short title, a sentence or two in plain words, and the technical detail. */
export type SecurityFact = {
  readonly title: string;
  readonly text: string;
  /** For readers who want the exact mechanism. */
  readonly detail?: string;
};

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;

/** A duration as people say it: "30 minutes", "1 minute", "45 seconds". */
export const formatDuration = (ms: number): string =>
  ms % MINUTE_MS === 0
    ? plural(ms / MINUTE_MS, "minute")
    : plural(Math.ceil(ms / SECOND_MS), "second");

const ORDINAL_SUFFIXES: Readonly<Record<number, string>> = { 1: "st", 2: "nd", 3: "rd" };

/** "3rd", "5th", "8th", "21st". */
const ordinal = (n: number): string => {
  const lastTwo = n % 100;
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? "th" : (ORDINAL_SUFFIXES[n % 10] ?? "th");
  return `${n}${suffix}`;
};

const formatCount = (n: number) => n.toLocaleString("en-US");

const joinWithAnd = (items: readonly string[]): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export const SECURITY_GROUP_TITLES = {
  password: "Your password",
  locking: "When the wallet locks",
  wrongPasswords: "Wrong passwords",
  backups: "Backups",
  limits: "What Maroni can't do for you",
} as const;

const { algorithm, hash, iterations, keyBits } = PASSWORD_KEY_DERIVATION;

export const SECRETS_ENCRYPTED: SecurityFact = {
  title: "Seed phrases and secret keys are encrypted with your password",
  text: `Maroni stores them encrypted with a key made from your password. Making that key takes ${formatCount(iterations)} rounds of hashing, which slows down anyone who tries to guess your password. A short or common password can still be guessed.`,
  detail: `${AES_MODE} with a ${keyBits}-bit key from ${algorithm}-${hash}, ${formatCount(iterations)} iterations, and a new random salt for each secret.`,
};

export const LEDGER_KEYS: SecurityFact = {
  title: "Ledger accounts keep their keys on the Ledger",
  text: "Maroni stores their addresses and public keys, never a private key. You approve each signature on the device.",
};

export const SOCIAL_KEYS: SecurityFact = {
  title: "Social sign-in accounts have no key stored here",
  text: "Maroni stores no key for an account you added through a social sign-in. Each time you sign with it, you sign in again and the Web3Auth network returns its key.",
};

export const PASSWORD_STAYS_WITH_YOU: SecurityFact = {
  title: "Only you know your password",
  text: "Maroni uses it on this device to decrypt your secrets. It doesn't store the password or send it anywhere.",
};

/** `whenForgotten` says how to start over in this app. */
export const noPasswordReset = (whenForgotten: string): SecurityFact => ({
  title: "Nobody can reset your password",
  text: `There is no reset and no recovery, not even by the makers of Maroni. ${whenForgotten}`,
});

export const PASSWORD_AND_COPY: SecurityFact = {
  title: "Your password and a copy of your data open the wallet",
  text: "Anyone who has a copy of what Maroni stores here, or a backup file, and knows your password can use your funds. Use a password that you use nowhere else.",
};

export const SEED_PHRASE_NEEDS_NO_PASSWORD: SecurityFact = {
  title: "A seed phrase needs no password",
  text: "Each seed phrase restores its accounts in a wallet app on any device, without your password. Anyone who has it can take the funds of those accounts.",
};

export const PASSWORD_CHANGE: SecurityFact = {
  title: "Changing your password re-encrypts your secrets",
  text: "Maroni encrypts every seed phrase and secret key again with the new password.",
};

export const SIGNING_ASKS: SecurityFact = {
  title: "Every signature asks for your password",
  text: "Signing with a seed phrase or secret key account asks for your password each time. A Ledger account asks for approval on the Ledger, and a social account for a new sign-in.",
};

const waitsFromFewestFailures = ATTEMPT_WAITS.toSorted((a, b) => a.afterFailures - b.afterFailures);

const describeWaits = (): string => {
  const [first, ...rest] = waitsFromFewestFailures;
  if (first === undefined) {
    return "";
  }
  const firstSentence = `From the ${ordinal(first.afterFailures)} wrong password in a row, Maroni waits ${formatDuration(first.waitMs)} before it checks another one.`;
  const later = rest.map(({ afterFailures, waitMs }, index) =>
    index === 0
      ? `From the ${ordinal(afterFailures)} it waits ${formatDuration(waitMs)}`
      : `from the ${ordinal(afterFailures)}, ${formatDuration(waitMs)}`
  );
  return later.length === 0 ? firstSentence : `${firstSentence} ${joinWithAnd(later)}.`;
};

export const WRONG_PASSWORD_WAITS: SecurityFact = {
  title: "Wrong passwords make Maroni wait",
  text: `${describeWaits()} The right password sets the count back to zero.`,
};

/** `whereCountIsKept` says where this app keeps the count and what that means. */
export const waitCoversEveryPrompt = (whereCountIsKept: string): SecurityFact => ({
  title: "The wait covers every password prompt",
  text: `While a wait runs, Maroni refuses your wallet password wherever you type it, without checking it. ${whereCountIsKept}`,
});

export const LIMIT_IS_ONLY_IN_THE_APP: SecurityFact = {
  title: "This only slows guessing inside Maroni",
  text: "Someone with a copy of your stored data can delete the count, or try passwords against the copy directly, as fast as their computer allows. Only a long password that you use nowhere else protects you then.",
};

export const OLDER_BACKUPS: SecurityFact = {
  title: "Older backups keep their old password",
  text: "Changing your password doesn't change backup files you saved before. Their secrets stay encrypted with the password the wallet had when you saved them.",
};

export const NO_COPY_ONLINE: SecurityFact = {
  title: "No copy online",
  text: "Maroni doesn't keep your wallet or your password on any server.",
};

export const NO_RECOVERY: SecurityFact = {
  title: "No recovery",
  text: "Nobody can restore your accounts for you, not even the makers of Maroni. Keep your seed phrases written down somewhere safe and offline.",
};

/** True of an app that has no passkey unlock at all; the web app says what it has instead. */
export const NO_BIOMETRIC_UNLOCK: SecurityFact = {
  title: "No fingerprint, face or passkey unlock",
  text: "Maroni doesn't use biometrics, passkeys or your system's keychain. Your password is what protects your secrets.",
};

export const LIMITS: readonly SecurityFact[] = [NO_COPY_ONLINE, NO_RECOVERY, NO_BIOMETRIC_UNLOCK];

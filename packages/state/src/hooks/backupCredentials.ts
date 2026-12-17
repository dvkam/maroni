const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isHex = (value: unknown): value is string =>
  typeof value === "string" && /^(?:[0-9a-f]{2})+$/i.test(value);

// The legacy encrypted form that the wallet's password check and decrypt read.
const hasSecret = (secrets: unknown, key: unknown): boolean => {
  if (!isRecord(secrets) || typeof key !== "string" || key === "" || !Object.hasOwn(secrets, key)) {
    return false;
  }
  const secret = secrets[key];
  return isRecord(secret) && isHex(secret["iv"]) && isHex(secret["salt"]) && isHex(secret["data"]);
};

/** Checks migrated backup accounts, never the older schemas still stored in a desktop profile. */
export const hasBackupAccountSecrets = (
  accounts: Record<string, unknown>,
  requireDefaultAccount = true
): boolean => {
  const items = accounts["items"];
  if (!Array.isArray(items) || items.length === 0) {
    return false;
  }
  const hasAccountSecret = (account: unknown): boolean => {
    if (!isRecord(account)) {
      return false;
    }
    if (account["type"] === "mnemonic") {
      return hasSecret(accounts["seedPhrases"], account["seedFingerPrint"]);
    }
    if (account["type"] === "secret_key") {
      const address = account["address"];
      return isRecord(address) && hasSecret(accounts["secretKeys"], address["pkh"]);
    }
    // Ledger and social accounts keep their signing keys outside this backup.
    return account["type"] === "ledger" || account["type"] === "social";
  };
  const defaultAccount = accounts["defaultAccount"];
  return (
    items.every(hasAccountSecret) &&
    (!requireDefaultAccount ||
      defaultAccount === null ||
      defaultAccount === undefined ||
      hasAccountSecret(defaultAccount))
  );
};

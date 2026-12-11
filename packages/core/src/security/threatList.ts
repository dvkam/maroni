import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

import { type ThreatListAdapter } from "./types";

// SHA-256 of each entry, as lowercase hex: of the address as written, or of the lowercase
// host name. Both lists are empty until entries are added here; nothing is ever fetched.
const BUNDLED_ADDRESS_HASHES: readonly string[] = [];
const BUNDLED_DOMAIN_HASHES: readonly string[] = [];

export const hashThreatListEntry = (entry: string): string =>
  bytesToHex(sha256(utf8ToBytes(entry)));

/** The sets are built on the first lookup, not when the app starts. */
export const createThreatList = (entries: {
  readonly addressHashes: readonly string[];
  readonly domainHashes: readonly string[];
}): ThreatListAdapter => {
  let addresses: Set<string> | undefined;
  let domains: Set<string> | undefined;
  return {
    hasAddress: pkh => {
      addresses ??= new Set(entries.addressHashes);
      return addresses.size > 0 && addresses.has(hashThreatListEntry(pkh));
    },
    hasDomain: hostname => {
      domains ??= new Set(entries.domainHashes);
      if (domains.size === 0) {
        return false;
      }
      // "app.scam.example" is listed when "scam.example" is.
      const labels = hostname.toLowerCase().split(".");
      for (let from = 0; from < labels.length - 1; from++) {
        if (domains.has(hashThreatListEntry(labels.slice(from).join(".")))) {
          return true;
        }
      }
      return false;
    },
  };
};

export const bundledThreatList = createThreatList({
  addressHashes: BUNDLED_ADDRESS_HASHES,
  domainHashes: BUNDLED_DOMAIN_HASHES,
});

import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

import { type ThreatListAdapter } from "./types";

// SHA-256 of each entry, as lowercase hex: of the address as written, or of the lowercase
// host name. Both lists are empty until entries are added here; nothing is ever fetched.
const BUNDLED_ADDRESS_HASHES: readonly string[] = [];
const BUNDLED_DOMAIN_HASHES: readonly string[] = [];

/** Which parts of the list built into the app have no entries, so that the apps can say so. */
export const bundledThreatListIsEmpty = {
  addresses: BUNDLED_ADDRESS_HASHES.length === 0,
  domains: BUNDLED_DOMAIN_HASHES.length === 0,
} as const;

// The longest name DNS allows, and how many of a name's last labels are compared. An entry is
// a site's domain or a name a few levels below it, so an entry of more labels is not matched.
const MAX_HOST_LENGTH = 253;
const MAX_LABELS = 10;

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
      // "app.scam.example" is listed when "scam.example" is. Only the end of the name can match
      // an entry, so a very long name, which the requesting app chooses, is not hashed in full.
      const tail = hostname.length > MAX_HOST_LENGTH ? hostname.slice(-MAX_HOST_LENGTH) : hostname;
      const labels = tail.toLowerCase().split(".");
      if (tail !== hostname) {
        // The first label may have been cut in two.
        labels.shift();
      }
      for (let from = Math.max(0, labels.length - MAX_LABELS); from < labels.length - 1; from++) {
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

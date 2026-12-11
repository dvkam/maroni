import {
  type EstimatedAccountOperations,
  type KnownAddress,
  type PreflightContext,
  formatPreflightDisplay,
  runOperationPreflight,
} from "@maroni/core";

import { type WhatChangesCheck } from "./whatChangesCheck";

// Loaded together with the check, so that the card is ready when the result is.
export { WhatChangesCard } from "./WhatChangesCard";

const VERIFIED_SITE_NOTE =
  "The site that sent this request is verified, so Maroni also checked that its name does not imitate another site.";

const UNKNOWN_SITE_NOTE =
  "Maroni can't confirm which site sent this request, so it can't check the site's name.";

export type OperationToCheck = {
  readonly operations: EstimatedAccountOperations;
  /**
   * The requesting site's address, only when the protocol vouches for it. An address the dApp
   * declares for itself must not be passed: a scam site can declare the one it imitates.
   */
  readonly verifiedOrigin?: string | undefined;
  /** The user's own accounts and saved contacts, and nothing else. */
  readonly trustedAddresses: readonly KnownAddress[];
  /** Recipients of the user's past transfers that the app already knows of. */
  readonly recentOutgoingAddresses: readonly KnownAddress[];
  readonly tokenLookup: PreflightContext["tokenLookup"];
  /** The sender's token balances the app already knows of, by `${contract}:${tokenId}`. */
  readonly tokenBalances: ReadonlyMap<string, string>;
};

/**
 * Checks operations a dApp asks the user to sign, on the network they were estimated on. Runs at
 * most one simulation. Never throws: a check that fails ends as a "failed" result.
 */
export const checkOperationToSign = async ({
  operations,
  verifiedOrigin,
  ...known
}: OperationToCheck): Promise<WhatChangesCheck> => {
  const origin = verifiedOrigin?.trim() === "" ? undefined : verifiedOrigin;
  try {
    const report = await runOperationPreflight(operations, {
      network: operations.network,
      ...known,
      ...(origin === undefined ? {} : { originUrl: origin }),
    });
    return {
      state: "done",
      display: formatPreflightDisplay(report),
      siteNote: origin === undefined ? UNKNOWN_SITE_NOTE : VERIFIED_SITE_NOTE,
    };
  } catch {
    return { state: "failed" };
  }
};

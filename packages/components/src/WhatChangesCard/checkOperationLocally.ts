import {
  type EstimatedAccountOperations,
  type KnownAddress,
  type PreflightContext,
  formatPreflightDisplay,
  runLocalOperationPreflight,
} from "@maroni/core";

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

export const VERIFIED_SITE_NOTE =
  "The site that sent this request is verified, so Maroni also checked that its name does not imitate another site.";
export const UNKNOWN_SITE_NOTE =
  "Maroni can't confirm which site sent this request, so it can't check the site's name.";

/** Publishes local findings before any simulation or downloaded check can finish. */
export const checkOperationLocally = ({
  operations,
  verifiedOrigin,
  ...known
}: OperationToCheck) => {
  const origin = verifiedOrigin?.trim() === "" ? undefined : verifiedOrigin;
  return {
    state: "pending" as const,
    display: formatPreflightDisplay(
      runLocalOperationPreflight(operations, {
        network: operations.network,
        ...known,
        ...(origin === undefined ? {} : { originUrl: origin }),
      })
    ),
    siteNote: origin === undefined ? UNKNOWN_SITE_NOTE : VERIFIED_SITE_NOTE,
  };
};

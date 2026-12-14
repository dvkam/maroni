import { formatPreflightDisplay, runLocalOperationPreflight } from "@maroni/core";
import { type OperationToCheck } from "./checkOperationToSign";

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

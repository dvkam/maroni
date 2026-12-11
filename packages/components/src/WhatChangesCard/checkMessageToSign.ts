import { type PreflightDisplay, formatPreflightDisplay, runPayloadPreflight } from "@maroni/core";

/** What a "What changes" card shows: a finished check, or a check that could not run. */
export type WhatChangesCheck =
  | {
      readonly state: "done";
      readonly display: PreflightDisplay;
      /**
       * What the check could do knowing, or not knowing, which site asked. The display's
       * disclosure says everything else about the check, and nothing about this.
       */
      readonly siteNote: string;
    }
  | { readonly state: "failed" };

type SigningType = Parameters<typeof runPayloadPreflight>[0]["signingType"];

const VERIFIED_SITE_NOTE =
  "The site that sent this request is verified, so Maroni also checked that a sign-in message is for that site.";

const UNKNOWN_SITE_NOTE =
  "Maroni can't confirm which site sent this request, so it can't check that a sign-in message is for that site.";

/**
 * Checks a message a dApp asks the user to sign. Never throws: a check that fails ends as a
 * "failed" result, and signing stays possible.
 *
 * @param verifiedOrigin - the requesting site's address, only when the protocol vouches for it.
 *   An address the dApp declares for itself must not be passed: it would make a sign-in message
 *   for another site look like it belongs to the site that asked.
 */
export const checkMessageToSign = ({
  payload,
  signingType,
  verifiedOrigin,
}: {
  payload: string;
  signingType: SigningType;
  verifiedOrigin?: string | undefined;
}): WhatChangesCheck => {
  const origin = verifiedOrigin?.trim() === "" ? undefined : verifiedOrigin;
  try {
    const report = runPayloadPreflight({
      payload,
      signingType,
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

/** Signing waits for the user to acknowledge a check that recommends against it. */
export const isSigningGated = (check: WhatChangesCheck, acknowledged: boolean): boolean =>
  check.state === "done" && check.display.requiresAcknowledgement && !acknowledged;

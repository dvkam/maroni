import { type PreflightDisplay, formatPreflightDisplay, runPayloadPreflight } from "@maroni/core";

/** What a "What changes" card shows: a finished check, or a check that could not run. */
export type WhatChangesCheck =
  | {
      readonly state: "done";
      readonly display: PreflightDisplay;
      /** What the check looked at, in one or two sentences. */
      readonly scope: string;
    }
  | { readonly state: "failed" };

type SigningType = Parameters<typeof runPayloadPreflight>[0]["signingType"];

const MESSAGE_SCOPE =
  "Maroni checked whether this is a readable message or data that could authorise an operation, and whether a sign-in message is for the site that asked.";

const MESSAGE_SCOPE_WITHOUT_SITE =
  "Maroni checked whether this is a readable message or data that could authorise an operation. It can't confirm which site sent this request, so it can't check that a sign-in message is for that site.";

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
      scope: origin === undefined ? MESSAGE_SCOPE_WITHOUT_SITE : MESSAGE_SCOPE,
    };
  } catch {
    return { state: "failed" };
  }
};

/** Signing waits for the user to acknowledge a check that recommends against it. */
export const isSigningGated = (check: WhatChangesCheck, acknowledged: boolean): boolean =>
  check.state === "done" && check.display.requiresAcknowledgement && !acknowledged;

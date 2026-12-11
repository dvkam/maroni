import { type PreflightDisplay } from "@maroni/core";

/**
 * What a "What changes" card shows: a finished check, a check that could not run, or one that
 * is still running. Only the check of an operation is ever pending: it waits for the network.
 */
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
  | { readonly state: "failed" }
  | { readonly state: "pending" };

/**
 * Signing waits for the user to acknowledge a check that recommends against it. A check that is
 * still running holds nothing up: the user who is ready to sign does not wait for it.
 */
export const isSigningGated = (check: WhatChangesCheck, acknowledged: boolean): boolean =>
  check.state === "done" && check.display.requiresAcknowledgement && !acknowledged;

import { formatPreflightDisplay, runOperationPreflight } from "@maroni/core";

import { type WhatChangesCheck } from "./whatChangesCheck";

import {
  type OperationToCheck,
  UNKNOWN_SITE_NOTE,
  VERIFIED_SITE_NOTE,
} from "./checkOperationLocally";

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

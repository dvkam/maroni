import { BigNumber } from "bignumber.js";

import {
  type PreflightDisplay,
  type PreflightDisplayRow,
  type PreflightVerdict,
  type SecurityFinding,
  type SimulatedBalanceDelta,
} from "./types";

export const RISK_ACKNOWLEDGEMENT_LABEL = "I verified the risk and want to sign";

export const PREFLIGHT_DISCLOSURE =
  "This check does not guarantee that signing is safe. The result on chain can differ from this preview. Changes inside a contract other than transfers are not shown. A site's address is what the site itself reports. Scam sites and addresses are only recognised if they are on the list built into this app, which has no entries yet.";

// U+2212, the real minus sign: as wide as the plus in a font with tabular figures. Written as
// a code point because it is hard to tell from a hyphen when reading the source.
const MINUS = String.fromCodePoint(0x2212);

const toRow = (change: SimulatedBalanceDelta): PreflightDisplayRow => {
  const delta = BigNumber(change.delta);
  return {
    key: change.contract === undefined ? "tez" : `${change.contract}:${change.tokenId ?? "0"}`,
    direction: delta.isNegative() ? "out" : "in",
    amount: `${delta.isNegative() ? MINUS : "+"}${delta.abs().shiftedBy(-change.decimals).toFixed()}`,
    symbol: change.symbol,
    ...(change.contract === undefined ? {} : { contract: change.contract }),
    ...(change.tokenId === undefined ? {} : { tokenId: change.tokenId }),
  };
};

/**
 * Turns a preflight result into what a "What changes" card shows. The apps render this with
 * their own components; none of them decides wording or order.
 */
export const formatPreflightDisplay = (report: {
  readonly verdict: PreflightVerdict;
  readonly findings: readonly SecurityFinding[];
  readonly balanceChanges?: readonly SimulatedBalanceDelta[];
}): PreflightDisplay => ({
  verdict: report.verdict,
  requiresAcknowledgement: report.verdict === "block_recommended",
  acknowledgementLabel: RISK_ACKNOWLEDGEMENT_LABEL,
  simulationUnavailable: report.findings.some(({ code }) => code === "SIMULATION_UNAVAILABLE"),
  rows: (report.balanceChanges ?? []).map(toRow),
  notices: report.findings,
  disclosure: PREFLIGHT_DISCLOSURE,
});

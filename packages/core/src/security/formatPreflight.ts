import { BigNumber } from "bignumber.js";

import { bundledThreatListIsEmpty } from "./threatList";
import {
  type PayloadPreflightReport,
  type PreflightDisplay,
  type PreflightDisplayRow,
  type PreflightReport,
  type SimulatedBalanceDelta,
} from "./types";

export const RISK_ACKNOWLEDGEMENT_LABEL = "I verified the risk and want to sign";

const NO_GUARANTEE = "This check does not guarantee that signing is safe.";

// The limits of the check depend on what is signed. Nothing here depends on whether the
// requesting site is known: the apps say that next to this text, because only they know it.
export const OPERATION_DISCLOSURE = [
  NO_GUARANTEE,
  "The result on chain can differ from this preview.",
  "Changes inside a contract other than transfers are not shown.",
  bundledThreatListIsEmpty.addresses && bundledThreatListIsEmpty.domains
    ? "Maroni does not yet recognise known scam sites or addresses."
    : "Scam sites and addresses are only recognised if they are on the list built into Maroni.",
].join(" ");

// A message check compares sites with the list, never addresses: the requesting site and the
// one a sign-in message names.
export const MESSAGE_DISCLOSURE = [
  NO_GUARANTEE,
  "It checks whether you are asked to sign a readable message, a sign-in message, or data that could authorise an operation or that a contract could act on, and whether the names of the sites involved use letters that imitate other sites.",
  "It cannot tell what a message means to the site that asked, or what that site will do with your signature.",
  bundledThreatListIsEmpty.domains
    ? "Maroni does not yet recognise known scam sites."
    : "Scam sites are only recognised if they are on the list built into Maroni.",
].join(" ");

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
 *
 * Whether the result is about a message or an operation follows from the check that made it:
 * only runPayloadPreflight's result classifies a payload. The disclosure is worded for that kind.
 */
export const formatPreflightDisplay = (
  report: PreflightReport | PayloadPreflightReport
): PreflightDisplay => {
  const isMessage = "classification" in report;
  return {
    verdict: report.verdict,
    requiresAcknowledgement: report.verdict === "block_recommended",
    acknowledgementLabel: RISK_ACKNOWLEDGEMENT_LABEL,
    simulationUnavailable: report.findings.some(({ code }) => code === "SIMULATION_UNAVAILABLE"),
    rows: isMessage ? [] : report.balanceChanges.map(toRow),
    notices: report.findings,
    disclosure: isMessage ? MESSAGE_DISCLOSURE : OPERATION_DISCLOSURE,
  };
};

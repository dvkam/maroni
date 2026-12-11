import { type SigningType } from "@maroni/utils";

import { findLookalike } from "./addressPoisoning";
import { inspectApprovals } from "./approvalInspection";
import { collectAddresses } from "./micheline";
import { hostOf, inspectOrigin } from "./originChecks";
import { classifyPayload } from "./payloadClassifier";
import { simulateOperations } from "./simulateOperations";
import { bundledThreatList } from "./threatList";
import {
  type PayloadPreflightReport,
  type PreflightContext,
  type PreflightReport,
  type PreflightVerdict,
  type SecurityFinding,
  type SimulatedBalanceDelta,
  type ThreatListAdapter,
} from "./types";
import { type AccountOperations } from "../AccountOperations";
import { type Operation } from "../Operation";
import { withTimeout } from "../withTimeout";

const SIMULATION_TIMEOUT_MS = 15_000;

const RANK = { critical: 0, warn: 1, info: 2 } as const;

const verdictOf = (findings: readonly SecurityFinding[]): PreflightVerdict => {
  if (findings.some(({ severity }) => severity === "critical")) {
    return "block_recommended";
  }
  return findings.some(({ severity }) => severity === "warn") ? "warn" : "clear";
};

const mostSevereFirst = (findings: readonly SecurityFinding[]): SecurityFinding[] => {
  const sorted = [...findings];
  sorted.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  return sorted;
};

/** Where an operation sends tez or tokens, or whom it calls or delegates to. */
const destinationOf = (operation: Operation): string | undefined => {
  switch (operation.type) {
    case "tez":
    case "fa1.2":
    case "fa2":
    case "delegation":
      return operation.recipient.pkh;
    case "contract_call":
      return operation.contract.pkh;
    default:
      return undefined;
  }
};

/** Every address an operation names, including the ones inside a contract call's arguments. */
const addressesIn = (operation: Operation): string[] => {
  const addresses = [destinationOf(operation)];
  if (operation.type === "fa1.2" || operation.type === "fa2") {
    addresses.push(operation.contract.pkh);
  }
  if (operation.type === "contract_call") {
    addresses.push(...collectAddresses(operation.args));
  }
  return addresses.filter(address => address !== undefined);
};

const inspectOperations = (
  { operations }: AccountOperations,
  context: PreflightContext,
  threatList: ThreatListAdapter
): SecurityFinding[] => {
  const trusted = new Set(context.trustedAddresses.map(({ pkh }) => pkh));
  const known = [...context.trustedAddresses, ...(context.recentOutgoingAddresses ?? [])];

  const findings = inspectApprovals(operations, {
    isTrusted: pkh => trusted.has(pkh),
    tokenBalances: context.tokenBalances,
  });

  const lookalikes = new Set<string>();
  for (const destination of operations.map(destinationOf)) {
    const imitated = destination === undefined ? undefined : findLookalike(destination, known);
    if (destination !== undefined && imitated !== undefined && !lookalikes.has(destination)) {
      lookalikes.add(destination);
      findings.push({
        code: "ADDRESS_POISONING_MATCH",
        severity: "critical",
        title: "This address looks like one you know, but is a different one",
        detail: `${destination} begins and ends like ${
          imitated.label === undefined ? imitated.pkh : `${imitated.label} (${imitated.pkh})`
        }, but the middle is different. Scammers create such addresses so that they are picked by mistake. Compare the whole address before you continue.`,
        relatedAddress: imitated.pkh,
      });
    }
  }

  for (const address of new Set(operations.flatMap(addressesIn))) {
    if (threatList.hasAddress(address)) {
      findings.push({
        code: "BLOCKLISTED_ADDRESS",
        severity: "critical",
        title: "An address in this operation is on the list of known scams",
        detail: `${address} is on the list of scam addresses built into this app.`,
        relatedAddress: address,
      });
    }
  }

  if (context.originUrl !== undefined) {
    findings.push(...inspectOrigin(context.originUrl, threatList));
  }
  return findings;
};

const simulationUnavailable = (detail: string): SecurityFinding => ({
  code: "SIMULATION_UNAVAILABLE",
  severity: "warn",
  title: "The effect of this operation could not be previewed",
  detail,
});

const named = (
  change: SimulatedBalanceDelta,
  tokenLookup: PreflightContext["tokenLookup"]
): SimulatedBalanceDelta => {
  if (change.contract === undefined) {
    return change;
  }
  const token = tokenLookup(change.contract, change.tokenId ?? "0");
  return {
    ...change,
    symbol: token?.symbol ?? (change.symbol === "" ? "tokens" : change.symbol),
    decimals: token?.decimals ?? change.decimals,
  };
};

/**
 * Checks operations before they are signed: what they would change for the sender, and
 * whether anything about them matches a known way of taking a user's funds.
 *
 * Never throws. A simulation that fails or times out yields no balance changes at all and a
 * warning, and leaves the other findings in place.
 */
export const runOperationPreflight = async (
  operations: AccountOperations,
  context: PreflightContext
): Promise<PreflightReport> => {
  const findings = inspectOperations(operations, context, context.threatList ?? bundledThreatList);

  let balanceChanges: SimulatedBalanceDelta[] = [];
  if (operations.type === "proposal") {
    // Simulating a proposal shows the cost of proposing, not what the multisig will do with it.
    findings.push(
      simulationUnavailable(
        "This is a proposal to a multisig account. Its operations run later, when the multisig executes it, so their effect cannot be shown now."
      )
    );
  } else {
    try {
      const simulate = context.simulateFn ?? simulateOperations;
      const changes = await withTimeout(
        async () => simulate(operations, context.network),
        SIMULATION_TIMEOUT_MS
      );
      balanceChanges = changes.map(change => named(change, context.tokenLookup));
    } catch {
      findings.push(
        simulationUnavailable(
          "The network could not say in advance what this operation does, so no balance changes are shown. That happens when the operation would fail, and when the network cannot be reached."
        )
      );
    }
  }

  return { verdict: verdictOf(findings), balanceChanges, findings: mostSevereFirst(findings) };
};

/**
 * Checks a payload before it is signed. Runs no network request, so it can be called while
 * rendering.
 */
export const runPayloadPreflight = (input: {
  payload: string;
  signingType: SigningType;
  originUrl?: string;
  threatList?: ThreatListAdapter;
}): PayloadPreflightReport => {
  const threatList = input.threatList ?? bundledThreatList;
  const { classification, findings } = classifyPayload(input.payload, input.signingType);

  // A sign-in message names the site it is for; that name gets the same checks.
  const origins = [
    input.originUrl,
    classification.kind === "siwt" ? classification.domain : undefined,
  ];
  const checkedHosts = new Set<string>();
  for (const origin of origins) {
    const host = origin === undefined ? undefined : hostOf(origin);
    if (origin !== undefined && host !== undefined && !checkedHosts.has(host)) {
      checkedHosts.add(host);
      findings.push(...inspectOrigin(origin, threatList));
    }
  }

  return { verdict: verdictOf(findings), classification, findings: mostSevereFirst(findings) };
};

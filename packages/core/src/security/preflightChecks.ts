import { type SigningType } from "@maroni/utils";

import { findLookalike } from "./addressPoisoning";
import { inspectApprovals } from "./approvalInspection";
import { collectAddresses, isUnnamedEntrypointCall } from "./micheline";
import { hostOf, inspectOrigin, shownHost } from "./originChecks";
import { classifyPayload } from "./payloadClassifier";
import { simulateOperations } from "./simulateOperations";
import { bundledThreatList } from "./threatList";
import { readTokenTransfers } from "./tokenTransfers";
import {
  type PayloadClassification,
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

/** The recipients of a token transfer that the batch asks a token contract for directly. */
const tokenRecipientsOf = (operation: Operation): string[] => {
  if (operation.type !== "contract_call" || operation.entrypoint !== "transfer") {
    return [];
  }
  const transfers = readTokenTransfers(operation.contract.pkh, operation.args) ?? [];
  return transfers.map(({ to }) => to.address);
};

const unreadableCall = (contract: string): SecurityFinding => ({
  code: "UNREADABLE_CONTRACT_CALL",
  severity: "critical",
  title: "Calls a contract in a way that could not be read",
  detail: `This operation calls ${contract} in a form this app cannot read, so it cannot tell what the call does. It may change who can move your tokens, or move them. Treat it as doing so unless you know what the app is asking for.`,
  relatedAddress: contract,
});

const uncheckedOperation: SecurityFinding = {
  code: "UNREADABLE_CONTRACT_CALL",
  severity: "critical",
  title: "This operation could not be read",
  detail:
    "This app could not check what this operation does. It may change who can move your tokens, or move them. Treat it as doing so unless you know what the app is asking for.",
};

const inspectOperations = (
  { operations, sender }: AccountOperations,
  context: PreflightContext,
  threatList: ThreatListAdapter
): SecurityFinding[] => {
  const trusted = new Set(context.trustedAddresses.map(({ pkh }) => pkh));
  const known = [...context.trustedAddresses, ...(context.recentOutgoingAddresses ?? [])];
  const findings: SecurityFinding[] = [];

  // Every address the operations name, including the ones inside a call's arguments.
  const addresses = new Set<string>();
  // The operations whose arguments can be read in full; only these are looked into further.
  const readable: Operation[] = [];
  for (const operation of operations) {
    const destination = destinationOf(operation);
    if (destination !== undefined) {
      addresses.add(destination);
    }
    if (operation.type === "fa1.2" || operation.type === "fa2") {
      addresses.add(operation.contract.pkh);
    }
    if (operation.type !== "contract_call") {
      readable.push(operation);
      continue;
    }
    const inArguments = collectAddresses(operation.args);
    for (const address of inArguments ?? []) {
      addresses.add(address);
    }
    if (
      inArguments === undefined ||
      isUnnamedEntrypointCall(operation.entrypoint, operation.args)
    ) {
      findings.push(unreadableCall(operation.contract.pkh));
    } else {
      readable.push(operation);
    }
  }

  const approvals = inspectApprovals(readable, {
    sender: sender.address.pkh,
    isTrusted: pkh => trusted.has(pkh),
    tokenBalances: context.tokenBalances,
  });
  for (const finding of approvals) {
    findings.push(finding);
  }

  const recipients = [
    ...operations.map(destinationOf).filter(destination => destination !== undefined),
    ...readable.flatMap(tokenRecipientsOf),
  ];
  const lookalikes = new Set<string>();
  for (const destination of recipients) {
    const imitated = findLookalike(destination, known);
    if (imitated !== undefined && !lookalikes.has(destination)) {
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

  for (const address of addresses) {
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

/** Checks operations using only data already held by the app. Never waits for the network. */
export const runLocalOperationPreflight = (
  operations: AccountOperations,
  context: PreflightContext
): PreflightReport => {
  let findings: SecurityFinding[];
  try {
    findings = inspectOperations(operations, context, context.threatList ?? bundledThreatList);
  } catch {
    findings = [uncheckedOperation];
  }

  return { verdict: verdictOf(findings), balanceChanges: [], findings: mostSevereFirst(findings) };
};

/**
 * Checks operations before they are signed: what they would change for the sender, and
 * whether anything about them matches a known way of taking a user's funds.
 *
 * Never throws. A simulation that fails or times out yields no balance changes at all and a
 * warning, and leaves the other findings in place. Operations that cannot be inspected at all
 * yield a finding that recommends blocking.
 */
export const runOperationPreflight = async (
  operations: AccountOperations,
  context: PreflightContext
): Promise<PreflightReport> => {
  const findings = [...runLocalOperationPreflight(operations, context).findings];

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

type PayloadInput = {
  payload: string;
  signingType: SigningType;
  originUrl?: string;
  threatList?: ThreatListAdapter;
};

/**
 * A sign-in message names the site it signs the user in to. When another site asks for it,
 * that site can use the signature to sign in there as the user.
 */
const signInForAnotherSite = (
  originUrl: string | undefined,
  site: string
): SecurityFinding | undefined => {
  if (originUrl === undefined || originUrl.trim() === "") {
    return undefined;
  }
  const requester = hostOf(originUrl);
  const signedInTo = hostOf(site);
  if (requester !== undefined && requester === signedInTo) {
    return undefined;
  }
  const from = shownHost(requester ?? originUrl.trim());
  const to = shownHost(signedInTo ?? site);
  return {
    code: "SIGN_IN_SITE_MISMATCH",
    severity: "critical",
    title: "The sign-in message is for another site",
    detail: `${from} asks you to sign a message that signs you in to ${to}. With this signature, ${from} could sign in to ${to} as you. Sign only if you are signing in to ${to} itself.`,
  };
};

const checkPayload = (input: PayloadInput): PayloadPreflightReport => {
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
  if (classification.kind === "siwt") {
    const mismatch = signInForAnotherSite(input.originUrl, classification.domain);
    if (mismatch !== undefined) {
      findings.push(mismatch);
    }
  }

  return { verdict: verdictOf(findings), classification, findings: mostSevereFirst(findings) };
};

/**
 * Checks a payload before it is signed. Runs no network request, so it can be called while
 * rendering.
 *
 * Never throws. A payload that cannot be checked yields a finding that recommends blocking.
 */
export const runPayloadPreflight = (input: PayloadInput): PayloadPreflightReport => {
  try {
    return checkPayload(input);
  } catch {
    const classification: PayloadClassification = {
      kind: "opaque_hex",
      byteLength: typeof input.payload === "string" ? Math.floor(input.payload.length / 2) : 0,
    };
    return {
      verdict: "block_recommended",
      classification,
      findings: [
        {
          code: "OPAQUE_HEX_PAYLOAD",
          severity: "critical",
          title: "The data to sign could not be read",
          detail:
            "This app could not check the data to sign. Your signature could authorise something you cannot see. Sign only if you know what this app uses it for.",
        },
      ],
    };
  }
};

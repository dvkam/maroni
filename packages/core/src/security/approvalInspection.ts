import { BigNumber } from "bignumber.js";

import { type AddressValue, isRecord, pairLeaves, readAddressValue, readNat } from "./micheline";
import { type SecurityFinding } from "./types";
import { type Operation } from "../Operation";

// An FA1.2 allowance at or above this is "everything, forever" in practice.
const UNLIMITED_ALLOWANCE = BigNumber(2).pow(128);

type OperatorRecord = {
  readonly contract: string;
  readonly operator: string;
  /** Token ids whose grant is still in place at this point of the batch. */
  readonly standing: Set<string>;
  revokedAGrant: boolean;
};

type AllowanceRecord = {
  readonly contract: string;
  readonly spender: string;
  latest: BigNumber;
  wasNonZero: boolean;
};

const unreadableOperatorUpdate = (contract: string): SecurityFinding => ({
  code: "UNLIMITED_OPERATOR_GRANT",
  severity: "critical",
  title: "Changes who may move your tokens, in a way that could not be read",
  detail: `This operation changes token permissions in ${contract}, but not in a form this app can read. Treat it as giving another address control of your tokens.`,
  relatedAddress: contract,
});

const unreadableAllowance = (contract: string, spender: string | undefined): SecurityFinding => ({
  code: "FA12_APPROVE_SPENDER",
  severity: "critical",
  title: "Lets another address spend your tokens, in a way that could not be read",
  detail: `This operation sets how much ${
    spender ?? "another address"
  } may spend of your tokens in ${contract}, but the amount is not in a form this app can read. Treat it as letting them spend all of your tokens.`,
  relatedAddress: spender ?? contract,
});

type OperatorUpdate = {
  readonly add: boolean;
  readonly operator: AddressValue;
  readonly tokenId: string;
};

/**
 * One entry of an FA2 `update_operators` list: `Left (Pair owner operator token_id)` adds an
 * operator, `Right` with the same fields removes one.
 *
 * The owner has to be the sender. A contract that orders the fields differently would put
 * another address in the owner's place, and reading that address as the operator could take
 * one of the user's own addresses for the one being given control.
 */
const readOperatorUpdate = (entry: unknown, sender: string): OperatorUpdate | undefined => {
  if (!isRecord(entry) || (entry["prim"] !== "Left" && entry["prim"] !== "Right")) {
    return undefined;
  }
  const leaves = pairLeaves(entry["args"]);
  if (leaves?.length !== 3) {
    return undefined;
  }
  const owner = readAddressValue(leaves[0]);
  const operator = readAddressValue(leaves[1]);
  const tokenId = readNat(leaves[2]);
  if (owner?.key !== sender || operator === undefined || tokenId === undefined) {
    return undefined;
  }
  return { add: entry["prim"] === "Left", operator, tokenId: tokenId.toFixed() };
};

type Allowance =
  | { readonly kind: "allowance"; readonly spender: AddressValue; readonly value: BigNumber }
  | { readonly kind: "unreadable"; readonly spender?: string }
  | { readonly kind: "other" };

/**
 * The argument of an `approve` call. Other contracts have an `approve` entrypoint too (a
 * multisig takes a proposal number), so only the FA1.2 shape, two fields of which the first is
 * an address, is an allowance. With that shape, an amount that cannot be read is unreadable,
 * not something else.
 */
const readAllowance = (args: unknown): Allowance => {
  const leaves = pairLeaves(args);
  if (leaves === undefined) {
    return { kind: "unreadable" };
  }
  const spender = readAddressValue(leaves[0]);
  if (leaves.length !== 2 || spender === undefined) {
    return { kind: "other" };
  }
  const value = readNat(leaves[1]);
  return value === undefined
    ? { kind: "unreadable", spender: spender.address }
    : { kind: "allowance", spender, value };
};

/**
 * Looks at FA2 `update_operators` and FA1.2 `approve` calls in a batch, in order, and reports
 * permissions that end up with an address the user does not know.
 *
 * Grants and revocations are paired by the full address value, entrypoint included, as the
 * token contract pairs them. Whether an address is known is decided on the address alone.
 *
 * It only sees calls made directly by the batch. A permission granted from inside another
 * contract's code is not visible here.
 */
export const inspectApprovals = (
  operations: readonly Operation[],
  context: {
    /** The address the operations run from: the owner of the tokens they can give away. */
    readonly sender: string;
    readonly isTrusted: (pkh: string) => boolean;
    readonly tokenBalances?: ReadonlyMap<string, string> | undefined;
  }
): SecurityFinding[] => {
  const findings: SecurityFinding[] = [];
  const operators = new Map<string, OperatorRecord>();
  const allowances = new Map<string, AllowanceRecord>();

  for (const operation of operations) {
    if (operation.type !== "contract_call") {
      continue;
    }
    const contract = operation.contract.pkh;

    if (operation.entrypoint === "update_operators") {
      if (!Array.isArray(operation.args)) {
        findings.push(unreadableOperatorUpdate(contract));
        continue;
      }
      for (const entry of operation.args) {
        const update = readOperatorUpdate(entry, context.sender);
        if (update === undefined) {
          findings.push(unreadableOperatorUpdate(contract));
          continue;
        }
        const key = `${contract}|${update.operator.key}`;
        const record = operators.get(key) ?? {
          contract,
          operator: update.operator.address,
          standing: new Set<string>(),
          revokedAGrant: false,
        };
        operators.set(key, record);
        if (update.add) {
          record.standing.add(update.tokenId);
        } else if (record.standing.delete(update.tokenId)) {
          record.revokedAGrant = true;
        }
      }
    }

    if (operation.entrypoint === "approve") {
      const allowance = readAllowance(operation.args);
      if (allowance.kind === "unreadable") {
        findings.push(unreadableAllowance(contract, allowance.spender));
      }
      if (allowance.kind !== "allowance") {
        continue;
      }
      const key = `${contract}|${allowance.spender.key}`;
      const record = allowances.get(key) ?? {
        contract,
        spender: allowance.spender.address,
        latest: allowance.value,
        wasNonZero: false,
      };
      allowances.set(key, record);
      record.latest = allowance.value;
      record.wasNonZero ||= allowance.value.isGreaterThan(0);
    }
  }

  for (const { contract, operator, standing, revokedAGrant } of operators.values()) {
    if (context.isTrusted(operator)) {
      continue;
    }
    if (standing.size > 0) {
      findings.push({
        code: "UNLIMITED_OPERATOR_GRANT",
        severity: "critical",
        title: "Gives another address control of your tokens",
        detail: `${operator} would be able to move ${
          standing.size === 1 ? "one of your tokens" : `${standing.size} of your tokens`
        } in ${contract} out of your account at any time, without asking again. This stays in place until you remove it.`,
        relatedAddress: operator,
      });
    } else if (revokedAGrant) {
      findings.push({
        code: "TRANSIENT_OPERATOR_GRANT",
        severity: "warn",
        title: "Briefly gives another address control of your tokens",
        detail: `${operator} can move your tokens in ${contract} while this operation runs. The permission is removed again at the end, but whatever is moved in between stays moved.`,
        relatedAddress: operator,
      });
    }
  }

  for (const { contract, spender, latest, wasNonZero } of allowances.values()) {
    if (context.isTrusted(spender) || !wasNonZero) {
      continue;
    }
    const balance = context.tokenBalances?.get(`${contract}:0`);
    const base = { code: "FA12_APPROVE_SPENDER", relatedAddress: spender } as const;
    if (latest.isZero()) {
      findings.push({
        ...base,
        severity: "warn",
        title: "Briefly lets another address spend your tokens",
        detail: `${spender} may spend your tokens in ${contract} while this operation runs. The allowance is set back to zero at the end, but whatever is spent in between stays spent.`,
      });
    } else if (latest.isGreaterThanOrEqualTo(UNLIMITED_ALLOWANCE)) {
      findings.push({
        ...base,
        severity: "critical",
        title: "Lets another address spend all of your tokens",
        detail: `${spender} would be allowed to spend an unlimited amount of your tokens in ${contract}, now and later, without asking again.`,
      });
    } else if (balance !== undefined && latest.isGreaterThan(balance)) {
      findings.push({
        ...base,
        severity: "critical",
        title: "Lets another address spend all of your tokens",
        detail: `${spender} would be allowed to spend more of your tokens in ${contract} than you hold, now and later, without asking again.`,
      });
    } else {
      findings.push({
        ...base,
        severity: "warn",
        title: "Lets another address spend your tokens",
        detail: `${spender} would be allowed to spend up to ${latest.toFixed()} of the smallest units of your tokens in ${contract}, without asking again.`,
      });
    }
  }

  return findings;
};

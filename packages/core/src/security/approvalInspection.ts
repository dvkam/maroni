import { BigNumber } from "bignumber.js";

import { isRecord, pairLeaves, readAddress, readNat } from "./micheline";
import { type SecurityFinding } from "./types";
import { type Operation } from "../Operation";

// An FA1.2 allowance at or above this is "everything, forever" in practice.
const UNLIMITED_ALLOWANCE = BigNumber(2).pow(128);

type OperatorRecord = {
  readonly contract: string;
  readonly operator: string;
  /** Grants that are still in place at this point of the batch. */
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

/**
 * Looks at FA2 `update_operators` and FA1.2 `approve` calls in a batch, in order, and reports
 * permissions that end up with an address the user does not know.
 *
 * It only sees calls made directly by the batch. A permission granted from inside another
 * contract's code is not visible here.
 */
export const inspectApprovals = (
  operations: readonly Operation[],
  context: {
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
        const action = isRecord(entry) ? entry["prim"] : undefined;
        const [owner, operatorLeaf, tokenLeaf, ...rest] = pairLeaves(
          isRecord(entry) ? entry["args"] : undefined
        );
        const operator = readAddress(operatorLeaf);
        const tokenId = readNat(tokenLeaf);
        if (
          (action !== "Left" && action !== "Right") ||
          readAddress(owner) === undefined ||
          operator === undefined ||
          tokenId === undefined ||
          rest.length > 0
        ) {
          findings.push(unreadableOperatorUpdate(contract));
          continue;
        }
        const key = `${contract}|${operator}`;
        const record = operators.get(key) ?? {
          contract,
          operator,
          standing: new Set<string>(),
          revokedAGrant: false,
        };
        operators.set(key, record);
        const grant = `${readAddress(owner)}:${tokenId.toFixed()}`;
        if (action === "Left") {
          record.standing.add(grant);
        } else if (record.standing.delete(grant)) {
          record.revokedAGrant = true;
        }
      }
    }

    if (operation.entrypoint === "approve") {
      const leaves = pairLeaves(operation.args);
      const spender = readAddress(leaves[0]);
      const value = readNat(leaves[1]);
      // Other contracts have an `approve` entrypoint too (a multisig takes a proposal number).
      // Only the FA1.2 shape, an address and an amount, is an allowance.
      if (leaves.length !== 2 || spender === undefined || value === undefined) {
        continue;
      }
      const key = `${contract}|${spender}`;
      const record = allowances.get(key) ?? {
        contract,
        spender,
        latest: value,
        wasNonZero: false,
      };
      allowances.set(key, record);
      record.latest = value;
      record.wasNonZero ||= value.isGreaterThan(0);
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

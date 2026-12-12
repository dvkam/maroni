import { type Network } from "@maroni/tezos";
import { getErrorContext } from "@maroni/utils";

import { type AccountOperations, type EstimatedAccountOperations } from "./AccountOperations";
import { estimate } from "./estimate";
import { toLambda } from "./lambda";

export type BatchDryRunResult =
  | { readonly ok: true; readonly estimated: EstimatedAccountOperations }
  | {
      readonly ok: false;
      /**
       * Position in `operations.operations` of the first item that fails, or null when the
       * failure is not one item's fault: the network could not be reached, or the reveal that
       * an unrevealed signer needs does not go through.
       */
      readonly failingIndex: number | null;
      /** The error log's text for the failure, technical detail included. */
      readonly errorMessage: string;
      /**
       * Why it fails: a plain sentence to show, and the technical detail (the node's error, or
       * the address and status of a request that failed) to keep apart from it.
       */
      readonly reason: ErrorReason;
    };

export type ErrorReason = { readonly message: string; readonly detail?: string };

const reasonOf = (error: unknown) => {
  const context = getErrorContext(error, true);
  const reason: ErrorReason = {
    message: context.message,
    ...(context.detail === undefined ? {} : { detail: context.detail }),
  };
  return { errorMessage: context.description, reason };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

// In a batch that does not go through, the node marks the one operation that broke as
// "failed", the ones before it as "backtracked" and the ones after it as "skipped". An
// operation that ran but could not pay for its storage is "backtracked" too, and is told
// apart from the others by the errors it carries.
const failed = (result: unknown) => {
  if (!isRecord(result)) {
    return false;
  }
  const errors = result["errors"];
  return (
    result["status"] === "failed" ||
    (result["status"] === "backtracked" && Array.isArray(errors) && errors.length > 0)
  );
};

const hasFailed = (operation: unknown): boolean => {
  const metadata = isRecord(operation) ? operation["metadata"] : undefined;
  if (!isRecord(metadata)) {
    return false;
  }
  const internals = metadata["internal_operation_results"];
  return (
    failed(metadata["operation_result"]) ||
    (Array.isArray(internals) &&
      internals.some(internal => isRecord(internal) && failed(internal["result"])))
  );
};

const locate = (error: unknown, operations: AccountOperations): number | null => {
  // Taquito's TezosOperationError carries the node's result for every operation.
  const results = isRecord(error) ? error["operationsWithResults"] : undefined;
  // A proposal reaches the node as one call to the multisig, not as its items.
  if (!Array.isArray(results) || operations.type === "proposal") {
    return null;
  }
  // Taquito puts a reveal in front when the account needs one.
  const added = results.length - operations.operations.length;
  const index = added < 0 ? -1 : results.slice(added).findIndex(hasFailed);
  return index === -1 ? null : index;
};

/**
 * Estimates a batch and, if it would not go through, says which item is the cause.
 *
 * It asks the node once, whether the batch is fine or not. Items that cannot be part of a
 * multisig proposal at all are found before asking.
 */
export const dryRunBatchWithLocator = async (
  operations: AccountOperations,
  network: Network,
  deps: { estimateFn?: typeof estimate } = {}
): Promise<BatchDryRunResult> => {
  if (operations.type === "proposal") {
    for (const [index, operation] of operations.operations.entries()) {
      try {
        toLambda(operation);
      } catch (error) {
        return { ok: false, failingIndex: index, ...reasonOf(error) };
      }
    }
  }
  try {
    return { ok: true, estimated: await (deps.estimateFn ?? estimate)(operations, network) };
  } catch (error) {
    // For an unrevealed signer, `estimate` reports that instead of the node's answer, which it
    // keeps as the cause. When that answer names an item, the item's failure is the one to show.
    const rejection =
      isRecord(error) && !Array.isArray(error["operationsWithResults"]) ? error["cause"] : error;
    const failingIndex = locate(rejection, operations);
    return { ok: false, failingIndex, ...reasonOf(failingIndex === null ? error : rejection) };
  }
};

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
       * failure is not one item's fault: the network could not be reached, or the signer is
       * not revealed.
       */
      readonly failingIndex: number | null;
      readonly errorMessage: string;
    };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const failed = (result: unknown) => isRecord(result) && result["status"] === "failed";

// In a batch that does not go through, the node marks the one operation that broke as
// "failed", the ones before it as "backtracked" and the ones after it as "skipped".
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
        return {
          ok: false,
          failingIndex: index,
          errorMessage: getErrorContext(error, true).description,
        };
      }
    }
  }
  try {
    return { ok: true, estimated: await (deps.estimateFn ?? estimate)(operations, network) };
  } catch (error) {
    return {
      ok: false,
      failingIndex: locate(error, operations),
      errorMessage: getErrorContext(error, true).description,
    };
  }
};

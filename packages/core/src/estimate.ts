import { type Estimate } from "@taquito/taquito";
import {
  type Estimation,
  type Network,
  isAccountRevealed,
  makeToolkit,
  networkDisplayName,
} from "@maroni/tezos";

import { type AccountOperations, type EstimatedAccountOperations } from "./AccountOperations";
import { CustomError } from "@maroni/utils";

/**
 * Estimates (and simulates the execution of) the operations.
 *
 * @param operations - operations to be estimated with a particular transaction signer
 * @param network - the network to estimate on, recorded on the result
 * @returns operations with their estimated fees, gas and storage limits, and the network
 */
export const estimate = async (
  operations: AccountOperations,
  network: Network
): Promise<EstimatedAccountOperations> => {
  // ./helpers (and the Taquito/Michelson code it needs) is loaded on first use, not with the app.
  const [tezosToolkit, { operationsToBatchParams }] = await Promise.all([
    makeToolkit({
      type: "fake",
      signer: operations.signer,
      network,
    }),
    import("./helpers"),
  ]);
  try {
    const estimates = await tezosToolkit.estimate.batch(operationsToBatchParams(operations));

    let revealEstimate = undefined;
    // taquito automatically adds a reveal operation (sometimes)
    // if an account is not revealed yet
    if (estimates.length > operations.operations.length) {
      revealEstimate = estimateToEstimation(estimates.shift()!);
    }

    // Operations that were estimated before carry the network of that estimate; this one replaces it.
    const result: EstimatedAccountOperations = {
      ...operations,
      network,
      estimates: estimates.map(estimateToEstimation),
    };
    if (revealEstimate !== undefined) {
      result.revealEstimate = revealEstimate;
    } else {
      delete result.revealEstimate;
    }
    return result;
  } catch (err: unknown) {
    const isRevealed = await isAccountRevealed(operations.signer.address.pkh, network);

    if (!isRevealed) {
      const notRevealed = new CustomError(
        `Signer address is not revealed on ${networkDisplayName(network)}.`
      );
      // The node's answer stays reachable for callers that need to know which operation failed.
      // Not enumerable, like a cause given to the Error constructor.
      Object.defineProperty(notRevealed, "cause", {
        value: err,
        writable: true,
        configurable: true,
      });
      throw notRevealed;
    }

    throw err;
  }
};

const estimateToEstimation = (taquitoEstimate: Estimate): Estimation => ({
  storageLimit: taquitoEstimate.storageLimit,
  gasLimit: taquitoEstimate.gasLimit,
  // The way taquito works we need to take the max of suggestedFeeMutez and totalCost
  // because the suggestedFeeMutez does not include the storage & execution cost
  // and in these cases the totalCost is the one to go (so, for contract calls)
  // though totalCost doesn't work well with simple tez transfers and suggestedFeeMutez is more accurate
  fee: Math.max(taquitoEstimate.suggestedFeeMutez, taquitoEstimate.totalCost),
});

/* istanbul ignore file */
import { type TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";

import { type EstimatedAccountOperations } from "./AccountOperations";

export const executeOperations = async (
  operations: EstimatedAccountOperations,
  tezosToolkit: TezosToolkit
): Promise<BatchWalletOperation> => {
  // ./helpers (and the Taquito/Michelson code it needs) is loaded on first use, not with the app.
  const { operationsToWalletParams } = await import("./helpers");
  const params = operationsToWalletParams(operations);

  // For unrevealed tz4 (BLS) accounts, Taquito's PrepareProvider automatically
  // prepends a reveal operation with Proof of Possession via signer.provePossession().
  return tezosToolkit.wallet.batch(params).send();
};

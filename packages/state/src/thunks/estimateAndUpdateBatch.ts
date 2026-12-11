import { type AccountOperations, estimate } from "@maroni/core";
import { type Network } from "@maroni/tezos";

import { batchesActions } from "../slices/batches";
import { type MaroniThunk } from "../store";

export const estimateAndUpdateBatch =
  (operations: AccountOperations, network: Network): MaroniThunk<Promise<void>> =>
  async dispatch => {
    // check that the operation can be executed at least on its own
    await estimate(operations, network);
    dispatch(batchesActions.add({ operations, network }));
  };

import { type AccountOperations } from "@maroni/core";
import { DefaultNetworks, type Network, type NetworkName, type RawPkh } from "@maroni/tezos";

import { type ActionLike, createEmptyAction, createPayloadAction } from "./actionCreator";

type State = Record<NetworkName, AccountOperations[] | undefined>;

export const batchesInitialState: State = Object.fromEntries(
  DefaultNetworks.map(network => [network.name, []])
);

export const batchesActions = {
  reset: createEmptyAction("batches/reset"),
  // Don't use this action directly. Use thunk estimateAndUpdateBatch
  add: createPayloadAction<{ operations: AccountOperations; network: Network }>("batches/add"),
  clear: createPayloadAction<{ pkh: RawPkh; network: Network }>("batches/clear"),
  removeItem: createPayloadAction<{ pkh: RawPkh; index: number; network: Network }>(
    "batches/removeItem"
  ),
  removeByAccounts: createPayloadAction<RawPkh[]>("batches/removeByAccounts"),
};

const batchesReducer = (state: State = batchesInitialState, action: ActionLike): State => {
  if (batchesActions.reset.match(action)) {
    return batchesInitialState;
  }

  if (batchesActions.add.match(action)) {
    const { operations, network } = action.payload;
    const batches = state[network.name] ?? [];
    const existingIndex = batches.findIndex(
      batch => batch.sender.address.pkh === operations.sender.address.pkh
    );
    const nextBatches =
      existingIndex === -1
        ? [...batches, operations]
        : batches.map((batch, idx) =>
            idx === existingIndex
              ? { ...batch, operations: [...batch.operations, ...operations.operations] }
              : batch
          );
    return { ...state, [network.name]: nextBatches };
  }

  if (batchesActions.clear.match(action)) {
    const { pkh, network } = action.payload;
    const batches = state[network.name] ?? [];
    const index = batches.findIndex(batch => batch.sender.address.pkh === pkh);
    if (index === -1) {
      return state;
    }
    return {
      ...state,
      [network.name]: batches.filter((_, idx) => idx !== index),
    };
  }

  if (batchesActions.removeItem.match(action)) {
    const { pkh, index, network } = action.payload;
    const batches = state[network.name] ?? [];
    const batchIndex = batches.findIndex(batch => batch.sender.address.pkh === pkh);
    if (batchIndex === -1) {
      return state;
    }
    const existingBatch = batches[batchIndex];
    if (!existingBatch) {
      return state;
    }
    const nextOperations =
      index < existingBatch.operations.length
        ? existingBatch.operations.filter((_, idx) => idx !== index)
        : existingBatch.operations;
    const nextBatches =
      nextOperations.length === 0
        ? batches.filter((_, idx) => idx !== batchIndex)
        : batches.map((batch, idx) =>
            idx === batchIndex ? { ...batch, operations: nextOperations } : batch
          );
    return { ...state, [network.name]: nextBatches };
  }

  if (batchesActions.removeByAccounts.match(action)) {
    const pkhs = action.payload;
    return Object.fromEntries(
      Object.entries(state).map(([networkName, batches]) => {
        const newBatches = (batches ?? []).filter(
          batch => !pkhs.includes(batch.sender.address.pkh)
        );
        return [networkName, newBatches];
      })
    ) as State;
  }

  return state;
};

export const batchesSlice = {
  name: "batches" as const,
  reducer: batchesReducer,
  actions: batchesActions,
};

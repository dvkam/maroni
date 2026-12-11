import { type AccountOperations, type Operation } from "@maroni/core";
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
  /** Moves the item at `from` to position `to` within one account's batch. */
  reorderItem: createPayloadAction<{ pkh: RawPkh; from: number; to: number; network: Network }>(
    "batches/reorderItem"
  ),
  updateItem: createPayloadAction<{
    pkh: RawPkh;
    index: number;
    operation: Operation;
    network: Network;
  }>("batches/updateItem"),
  /** Puts a copy of the item right after it. */
  duplicateItem: createPayloadAction<{ pkh: RawPkh; index: number; network: Network }>(
    "batches/duplicateItem"
  ),
};

// Applies a change to the items of one account's batch. `change` returns undefined when there
// is nothing to do, for example for a position that does not exist; the state is then the
// same object as before.
const changeItems = (
  state: State,
  { pkh, network }: { pkh: RawPkh; network: Network },
  change: (operations: Operation[]) => Operation[] | undefined
): State => {
  const batches = state[network.name] ?? [];
  const batch = batches.find(candidate => candidate.sender.address.pkh === pkh);
  const operations = batch === undefined ? undefined : change(batch.operations);
  if (batch === undefined || operations === undefined) {
    return state;
  }
  return {
    ...state,
    [network.name]: batches.map(candidate =>
      candidate === batch ? { ...candidate, operations } : candidate
    ),
  };
};

// Positions come from the screen and may be anything a number can be; only a whole number
// that points at an item is one.
const isPosition = (value: number, operations: readonly Operation[]): boolean =>
  Number.isInteger(value) && value >= 0 && value < operations.length;

// A batch is signed by its account, so an operation that names its own sender has to name that
// account. A token transfer from another account would otherwise spend that account's tokens
// wherever it has given this one an allowance or operator rights, and a delegation or stake for
// another account could not be signed at all.
const belongsTo = (operation: Operation, pkh: RawPkh): boolean =>
  !("sender" in operation) || operation.sender.pkh === pkh;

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

  if (batchesActions.reorderItem.match(action)) {
    const { from, to } = action.payload;
    return changeItems(state, action.payload, operations => {
      const moved = operations[from];
      if (
        moved === undefined ||
        !isPosition(from, operations) ||
        !isPosition(to, operations) ||
        from === to
      ) {
        return undefined;
      }
      const rest = operations.filter((_, index) => index !== from);
      return [...rest.slice(0, to), moved, ...rest.slice(to)];
    });
  }

  if (batchesActions.updateItem.match(action)) {
    const { pkh, index, operation } = action.payload;
    return changeItems(state, action.payload, operations =>
      !isPosition(index, operations) || !belongsTo(operation, pkh)
        ? undefined
        : operations.map((existing, position) => (position === index ? operation : existing))
    );
  }

  // Duplicating and moving only rearrange items already in the batch, so neither can bring in
  // an operation for another account.
  if (batchesActions.duplicateItem.match(action)) {
    const { index } = action.payload;
    return changeItems(state, action.payload, operations => {
      const original = operations[index];
      return original === undefined || !isPosition(index, operations)
        ? undefined
        : [...operations.slice(0, index + 1), original, ...operations.slice(index + 1)];
    });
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

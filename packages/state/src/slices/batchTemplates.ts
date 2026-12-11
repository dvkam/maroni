import { type Operation } from "@maroni/core";
import { type Network, type NetworkName } from "@maroni/tezos";

import { type ActionLike, createEmptyAction, createPayloadAction } from "./actionCreator";

/** A named list of operations the user saved to load into a batch again later. */
export type BatchTemplate = {
  readonly id: string;
  readonly name: string;
  /** ISO 8601 */
  readonly createdAt: string;
  readonly operations: readonly Operation[];
};

// Kept apart from the batches: that slice is `network -> batches` and code walks all of its
// entries as such.
type State = Record<NetworkName, BatchTemplate[] | undefined>;

export const batchTemplatesInitialState: State = {};

export const batchTemplatesActions = {
  reset: createEmptyAction("batchTemplates/reset"),
  /**
   * Adds a template, or replaces the one with the same id. A template without operations is
   * ignored.
   */
  saveTemplate: createPayloadAction<{ template: BatchTemplate; network: Network }>(
    "batchTemplates/saveTemplate"
  ),
  deleteTemplate: createPayloadAction<{ id: string; network: Network }>(
    "batchTemplates/deleteTemplate"
  ),
};

const batchTemplatesReducer = (
  state: State = batchTemplatesInitialState,
  action: ActionLike
): State => {
  if (batchTemplatesActions.reset.match(action)) {
    return batchTemplatesInitialState;
  }

  if (batchTemplatesActions.saveTemplate.match(action)) {
    const { template, network } = action.payload;
    // Loaded into a batch, a template without operations would only leave an empty batch.
    if (template.operations.length === 0) {
      return state;
    }
    const templates = state[network.name] ?? [];
    return {
      ...state,
      [network.name]: templates.some(({ id }) => id === template.id)
        ? templates.map(existing => (existing.id === template.id ? template : existing))
        : [...templates, template],
    };
  }

  if (batchTemplatesActions.deleteTemplate.match(action)) {
    const { id, network } = action.payload;
    const templates = state[network.name] ?? [];
    if (!templates.some(template => template.id === id)) {
      return state;
    }
    return { ...state, [network.name]: templates.filter(template => template.id !== id) };
  }

  return state;
};

export const batchTemplatesSlice = {
  name: "batchTemplates" as const,
  reducer: batchTemplatesReducer,
  actions: batchTemplatesActions,
};

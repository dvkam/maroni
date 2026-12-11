import { createPayloadAction } from "../slices/actionCreator";

export type HydratePayload = {
  /** Stored top-level slices, by slice name. */
  readonly root: Readonly<Record<string, unknown>>;
  /** Stored fields of the accounts slice. */
  readonly accounts: Readonly<Record<string, unknown>>;
};

/** Dispatched once by the persistor with what it read from storage. */
export const hydrateAction = createPayloadAction<HydratePayload, "persist/hydrate">(
  "persist/hydrate"
);

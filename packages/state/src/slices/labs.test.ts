import { describe, expect, it } from "vitest";

import { labsActions, labsInitialState, labsSlice } from "./labs";

describe("labsSlice", () => {
  it("keeps TzEL off by default and resets the toggle", () => {
    expect(labsInitialState.tzelEnabled).toBe(false);
    const enabled = labsSlice.reducer(undefined, labsActions.setTzelEnabled(true));
    expect(enabled.tzelEnabled).toBe(true);
    expect(labsSlice.reducer(enabled, labsActions.reset())).toEqual(labsInitialState);
  });
});

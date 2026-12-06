import { describe, expect, it } from "vitest";

import { labsActions, labsInitialState, labsSlice } from "./labs";

describe("labsSlice", () => {
  it("defaults tzelEnabled to false with Shadownet endpoints", () => {
    expect(labsInitialState.tzelEnabled).toBe(false);
    expect(labsInitialState.tzelProverUrl).toContain("shadownet");
    expect(labsInitialState.tzelDetectionUrl).toContain("shadownet");
  });

  it("toggles tzelEnabled and updates endpoints", () => {
    let state = labsSlice.reducer(undefined, labsActions.setTzelEnabled(true));
    expect(state.tzelEnabled).toBe(true);

    state = labsSlice.reducer(
      state,
      labsActions.setTzelEndpoints({
        proverUrl: " https://prover.local.test ",
        detectionUrl: " https://detect.local.test ",
      })
    );
    expect(state.tzelProverUrl).toBe("https://prover.local.test");
    expect(state.tzelDetectionUrl).toBe("https://detect.local.test");

    state = labsSlice.reducer(state, labsActions.reset());
    expect(state).toEqual(labsInitialState);
  });
});

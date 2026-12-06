import { type PayloadAction, createSlice } from "@reduxjs/toolkit";

export type LabsState = {
  tzelEnabled: boolean;
  tzelProverUrl: string;
  tzelDetectionUrl: string;
};

export const labsInitialState: LabsState = {
  tzelEnabled: false,
  tzelProverUrl: "https://prover.tzel.shadownet.teztnets.com",
  tzelDetectionUrl: "https://detect.tzel.shadownet.teztnets.com",
};

export const labsSlice = createSlice({
  name: "labs",
  initialState: labsInitialState,
  reducers: {
    reset: () => labsInitialState,
    setTzelEnabled: (state, action: PayloadAction<boolean>) => {
      state.tzelEnabled = action.payload;
    },
    setTzelEndpoints: (
      state,
      action: PayloadAction<{ proverUrl: string; detectionUrl: string }>
    ) => {
      state.tzelProverUrl = action.payload.proverUrl.trim();
      state.tzelDetectionUrl = action.payload.detectionUrl.trim();
    },
  },
});

export const labsActions = labsSlice.actions;

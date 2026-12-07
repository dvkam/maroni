import { type PayloadAction, createSlice } from "@reduxjs/toolkit";

export type LabsState = {
  tzelEnabled: boolean;
};

export const labsInitialState: LabsState = { tzelEnabled: false };

export const labsSlice = createSlice({
  name: "labs",
  initialState: labsInitialState,
  reducers: {
    reset: () => labsInitialState,
    setTzelEnabled: (state, action: PayloadAction<boolean>) => {
      state.tzelEnabled = action.payload;
    },
  },
});

export const labsActions = labsSlice.actions;

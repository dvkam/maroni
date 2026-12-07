import { type PayloadAction, createSlice } from "@reduxjs/toolkit";

export const sessionSlice = createSlice({
  name: "session",
  initialState: {
    hasSession: false,
  },
  reducers: {
    setHasSession: (state, action: PayloadAction<boolean>) => {
      state.hasSession = action.payload;
    },
  },
});

export const { setHasSession } = sessionSlice.actions;

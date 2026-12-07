import { type PayloadAction, createSlice } from "@reduxjs/toolkit";

export type PersistedTzelEncryptedSeed = {
  version: 1;
  kdf: "pbkdf2-sha256";
  iterations: number;
  saltHex: string;
  ivHex: string;
  ciphertextHex: string;
};

export type LabsState = {
  tzelEnabled: boolean;
  tzelProverUrl: string;
  tzelDetectionUrl: string;
  tzelEncryptedSeed: PersistedTzelEncryptedSeed | null;
};

export const labsInitialState: LabsState = {
  tzelEnabled: false,
  tzelProverUrl: "https://prover.tzel.shadownet.teztnets.com",
  tzelDetectionUrl: "https://detect.tzel.shadownet.teztnets.com",
  tzelEncryptedSeed: null,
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
      const proverUrl = action.payload.proverUrl.trim();
      const detectionUrl = action.payload.detectionUrl.trim();
      if (proverUrl) {
        state.tzelProverUrl = proverUrl;
      }
      if (detectionUrl) {
        state.tzelDetectionUrl = detectionUrl;
      }
    },
    setTzelEncryptedSeed: (state, action: PayloadAction<PersistedTzelEncryptedSeed | null>) => {
      if (state.tzelEncryptedSeed !== null && action.payload !== null) {
        return;
      }
      state.tzelEncryptedSeed = action.payload;
    },
  },
});

export const labsActions = labsSlice.actions;

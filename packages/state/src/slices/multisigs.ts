import { createSlice } from "@reduxjs/toolkit";
import { type MultisigAccount } from "@maroni/core";
import { type RawPkh } from "@maroni/tezos";

type State = {
  /**
   * Stores user-assigned labels for multisig accounts (persisted).
   * The multisig accounts themselves and their pending operations live in TanStack Query.
   */
  labelsMap: Record<RawPkh, string>;
};

export const multisigsInitialState: State = { labelsMap: {} };

export const multisigsSlice = createSlice({
  name: "multisigs",
  initialState: multisigsInitialState,
  reducers: {
    reset: () => multisigsInitialState,
    addMultisigLabel: (
      state,
      { payload: { pkh, label } }: { payload: { pkh: RawPkh; label: string } }
    ) => {
      state.labelsMap[pkh] = label;
    },
    // Do not call this directly, use the RenameAccount thunk
    setName: (state, { payload }: { payload: { newName: string; account: MultisigAccount } }) => {
      const {
        account: {
          address: { pkh },
        },
        newName,
      } = payload;

      state.labelsMap[pkh] = newName;
    },
    removeMultisigsData: (state, { payload: addresses }: { payload: RawPkh[] }) => {
      const addressesSet = new Set(addresses);
      state.labelsMap = Object.fromEntries(
        Object.entries(state.labelsMap).filter(([pkh]) => !addressesSet.has(pkh))
      );
    },
  },
});

export const multisigsActions = multisigsSlice.actions;

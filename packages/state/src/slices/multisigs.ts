import { type MultisigAccount } from "@maroni/core";
import { type RawPkh } from "@maroni/tezos";

import { type ActionLike, createEmptyAction, createPayloadAction } from "./actionCreator";

type State = {
  /**
   * Stores user-assigned labels for multisig accounts (persisted).
   * The multisig accounts themselves and their pending operations live in TanStack Query.
   */
  labelsMap: Record<RawPkh, string>;
};

export const multisigsInitialState: State = { labelsMap: {} };

export const multisigsActions = {
  reset: createEmptyAction("multisigs/reset"),
  addMultisigLabel: createPayloadAction<{ pkh: RawPkh; label: string }>(
    "multisigs/addMultisigLabel"
  ),
  // Do not call this directly, use the RenameAccount thunk
  setName: createPayloadAction<{ newName: string; account: MultisigAccount }>("multisigs/setName"),
  removeMultisigsData: createPayloadAction<RawPkh[]>("multisigs/removeMultisigsData"),
};

const multisigsReducer = (state: State = multisigsInitialState, action: ActionLike): State => {
  if (multisigsActions.reset.match(action)) {
    return multisigsInitialState;
  }

  if (multisigsActions.addMultisigLabel.match(action)) {
    const { pkh, label } = action.payload;
    return {
      ...state,
      labelsMap: {
        ...state.labelsMap,
        [pkh]: label,
      },
    };
  }

  if (multisigsActions.setName.match(action)) {
    const {
      account: {
        address: { pkh },
      },
      newName,
    } = action.payload;

    return {
      ...state,
      labelsMap: {
        ...state.labelsMap,
        [pkh]: newName,
      },
    };
  }

  if (multisigsActions.removeMultisigsData.match(action)) {
    const addressesSet = new Set(action.payload);
    return {
      ...state,
      labelsMap: Object.fromEntries(
        Object.entries(state.labelsMap).filter(([pkh]) => !addressesSet.has(pkh))
      ),
    };
  }

  return state;
};

export const multisigsSlice = {
  name: "multisigs" as const,
  reducer: multisigsReducer,
  actions: multisigsActions,
};

import { type NetworkType } from "@ecadlabs/beacon-wallet";
import { type RawPkh } from "@maroni/tezos";

import { type ActionLike, createEmptyAction, createPayloadAction } from "./actionCreator";

export type DAppBeaconConnectionInfo = {
  accountPkh: RawPkh;
  networkType: NetworkType;
  /** Absent in older records, which cannot authorize requests without an SDK permission. */
  scopes?: readonly string[];
};

type State = Record<string, DAppBeaconConnectionInfo>;

export const beaconInitialState: State = {};

export const beaconActions = {
  reset: createEmptyAction("beacon/reset"),
  addConnection: createPayloadAction<{
    dAppId: string;
    accountPkh: RawPkh;
    networkType: NetworkType;
    scopes?: readonly string[];
  }>("beacon/addConnection"),
  removeConnection: createPayloadAction<string>("beacon/removeConnection"),
  removeConnections: createPayloadAction<RawPkh[]>("beacon/removeConnections"),
};

/**
 * Stores connection info between dApps and accounts.
 *
 * dApps are identified by dAppId (a unique string id generated from dApp public key).
 */
const beaconReducer = (state: State = beaconInitialState, action: ActionLike): State => {
  if (beaconActions.reset.match(action)) {
    return beaconInitialState;
  }

  if (beaconActions.addConnection.match(action)) {
    const { dAppId, accountPkh, networkType, scopes } = action.payload;
    return {
      ...state,
      [dAppId]: {
        accountPkh,
        networkType,
        ...(scopes === undefined ? {} : { scopes: [...scopes] }),
      },
    };
  }

  if (beaconActions.removeConnection.match(action)) {
    const dAppId = action.payload;
    if (!(dAppId in state)) {
      return state;
    }
    const { [dAppId]: _removed, ...rest } = state;
    return rest;
  }

  if (beaconActions.removeConnections.match(action)) {
    const pkhs = action.payload;
    return Object.fromEntries(
      Object.entries(state).filter(
        ([_, connectionInfo]) => !pkhs.includes(connectionInfo.accountPkh)
      )
    );
  }

  return state;
};

export const beaconSlice = {
  name: "beacon" as const,
  reducer: beaconReducer,
  actions: beaconActions,
};

import { type ActionLike, createEmptyAction } from "./actionCreator";

export type WalletConnectInfo = {
  peerListUpdatedToggle: boolean;
};

// mapping topic -> connection info
export type State = WalletConnectInfo;

export const wcInitialState: State = { peerListUpdatedToggle: false };

export const wcActions = {
  reset: createEmptyAction("walletconnect/reset"),
  togglePeerListUpdated: createEmptyAction("walletconnect/togglePeerListUpdated"),
};

/**
 * Stores connection info between dApps and accounts.
 *
 * dApps are identified by topic (a unique string id generated from dApp public key).
 */
const wcReducer = (state: State = wcInitialState, action: ActionLike): State => {
  if (wcActions.reset.match(action)) {
    return wcInitialState;
  }

  if (wcActions.togglePeerListUpdated.match(action)) {
    return {
      ...state,
      peerListUpdatedToggle: !state.peerListUpdatedToggle,
    };
  }

  return state;
};

export const wcSlice = {
  name: "walletconnect" as const,
  reducer: wcReducer,
  actions: wcActions,
};

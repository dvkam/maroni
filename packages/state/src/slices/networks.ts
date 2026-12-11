import {
  DefaultNetworks,
  MAINNET,
  type Network,
  isDefault,
  isEtherlinkMichelson,
} from "@maroni/tezos";

import { type ActionLike, createEmptyAction, createPayloadAction } from "./actionCreator";

type State = {
  available: Network[];
  current: Network;
};

const initialState: State = {
  available: DefaultNetworks,
  current: MAINNET,
};

export const networksActions = {
  reset: createEmptyAction("networks/reset"),
  setCurrent: createPayloadAction<Network>("networks/setCurrent"),
  upsertNetwork: createPayloadAction<Network>("networks/upsertNetwork"),
  removeNetwork: createPayloadAction<Network>("networks/removeNetwork"),
  /** Records the chain a custom network saved without one is on, as its RPC reported it. */
  recordChainId: createPayloadAction<{ name: string; rpcUrl: string; chainId: string }>(
    "networks/recordChainId"
  ),
};

const networksReducer = (state: State = initialState, action: ActionLike): State => {
  if (networksActions.reset.match(action)) {
    return initialState;
  }

  if (networksActions.setCurrent.match(action)) {
    return {
      ...state,
      current: action.payload,
    };
  }

  if (networksActions.upsertNetwork.match(action)) {
    const network = action.payload;
    if (isDefault(network)) {
      return state;
    }
    const index = state.available.findIndex(n => n.name === network.name);
    // If the current network is the one we're updating, update it too
    // otherwise, it's going to be changed only
    // when we switch to another one and back to the current one
    const current = state.current.name === network.name ? network : state.current;
    const available =
      index !== -1
        ? state.available.map((existing, idx) => (idx === index ? network : existing))
        : [...state.available, network];

    return {
      ...state,
      available,
      current,
    };
  }

  if (networksActions.recordChainId.match(action)) {
    const { name, rpcUrl, chainId } = action.payload;
    // Only a network that still has the RPC that reported the chain, and no chain recorded yet:
    // the user may have edited it while the RPC was being asked.
    const record = (network: Network): Network =>
      !isEtherlinkMichelson(network) &&
      !isDefault(network) &&
      network.name === name &&
      network.rpcUrl === rpcUrl &&
      network.chainId === undefined
        ? { ...network, chainId }
        : network;
    return {
      ...state,
      available: state.available.map(record),
      current: record(state.current),
    };
  }

  if (networksActions.removeNetwork.match(action)) {
    const network = action.payload;
    if (isDefault(network)) {
      return state;
    }
    return {
      ...state,
      available: state.available.filter(n => n.name !== network.name),
    };
  }

  return state;
};

export const networksSlice = {
  name: "networks" as const,
  reducer: networksReducer,
  actions: networksActions,
};

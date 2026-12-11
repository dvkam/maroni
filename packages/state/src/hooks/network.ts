import {
  EtherlinkMichelsonNetworks,
  fetchChainId,
  getEtherlinkMichelsonNetwork,
  isDefault,
  isEtherlinkMichelson,
  networkSelectionId,
} from "@maroni/tezos";
import { useEffect, useMemo } from "react";

import { useAppSelector } from "./useAppSelector";
import { networksActions } from "../slices";
import { useAppDispatch } from "./useAppDispatch";

export const useSelectedNetwork = () =>
  useAppSelector(state => {
    const network = state.networks.current;
    return isEtherlinkMichelson(network)
      ? (getEtherlinkMichelsonNetwork(network.name) ?? network)
      : network;
  });

/**
 * Records the chain of the selected custom network if it was saved before Maroni recorded one,
 * from the first chain id its RPC reports. From then on, signing on it refuses another chain.
 * A failed request is tried again the next time the network is selected.
 */
export const useRecordSelectedNetworkChainId = () => {
  const network = useAppSelector(state => state.networks.current);
  const dispatch = useAppDispatch();
  const { name, rpcUrl } = network;
  const needsChainId =
    !isEtherlinkMichelson(network) && !isDefault(network) && network.chainId === undefined;

  useEffect(() => {
    let isCurrent = true;
    if (needsChainId) {
      void fetchChainId(rpcUrl).then(
        chainId => {
          if (isCurrent) {
            dispatch(networksActions.recordChainId({ name, rpcUrl, chainId }));
          }
        },
        () => {}
      );
    }
    return () => {
      isCurrent = false;
    };
  }, [dispatch, name, rpcUrl, needsChainId]);
};

export const useBuyTezUrl = (pkh?: string) => {
  const network = useSelectedNetwork();
  let buyTezUrl = network.buyTezUrl;

  if (buyTezUrl && network.name === "mainnet") {
    buyTezUrl += `/default/widget/?commodity=XTZ&address=${pkh}&network=tezos&commodity_id=xtz.simple.tezos`;
  }

  return buyTezUrl;
};

export const useAvailableNetworks = () => {
  const storedNetworks = useAppSelector(state => state.networks.available);
  return useMemo(
    () => storedNetworks.filter(network => !isEtherlinkMichelson(network)),
    [storedNetworks]
  );
};

export const useSelectableNetworks = () => {
  const storedNetworks = useAvailableNetworks();
  return useMemo(() => [...storedNetworks, ...EtherlinkMichelsonNetworks], [storedNetworks]);
};

export const useFindNetwork = () => {
  const availableNetworks = useAvailableNetworks();

  return (name: string) =>
    availableNetworks.find(network => network.name.toLowerCase() === name.toLowerCase());
};

/**
 * Changes network.
 * Network-scoped server state in TanStack Query is keyed by network name,
 * so switching networks automatically switches to the target network's cache.
 */
export const useSelectNetwork = () => {
  const availableNetworks = useSelectableNetworks();
  const dispatch = useAppDispatch();

  return (name: string) => {
    const selected =
      availableNetworks.find(network => networkSelectionId(network) === name) ??
      availableNetworks.find(network => !isEtherlinkMichelson(network) && network.name === name);
    if (!selected) {
      return;
    }
    dispatch(networksActions.setCurrent(selected));
  };
};

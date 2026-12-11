import {
  EtherlinkMichelsonNetworks,
  getEtherlinkMichelsonNetwork,
  isEtherlinkMichelson,
  networkSelectionId,
} from "@maroni/tezos";
import { useMemo } from "react";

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

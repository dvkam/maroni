import { useDispatch } from "react-redux";

import { useAppSelector } from "./useAppSelector";
import { networksActions } from "../slices";

export const useSelectedNetwork = () => useAppSelector(s => s.networks.current);

export const useBuyTezUrl = (pkh?: string) => {
  const network = useSelectedNetwork();
  let buyTezUrl = network.buyTezUrl;

  if (buyTezUrl && network.name === "mainnet") {
    buyTezUrl += `/default/widget/?commodity=XTZ&address=${pkh}&network=tezos&commodity_id=xtz.simple.tezos`;
  }

  return buyTezUrl;
};

export const useAvailableNetworks = () => useAppSelector(s => s.networks.available);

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
  const availableNetworks = useAvailableNetworks();
  const dispatch = useDispatch();

  return (name: string) => {
    const selected = availableNetworks.find(network => network.name === name);
    if (!selected) {
      return;
    }
    dispatch(networksActions.setCurrent(selected));
  };
};

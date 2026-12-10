import { type Network, SHADOWNET } from "@maroni/tezos";

import { useSelectedNetwork } from "./network";
import { useAppDispatch } from "./useAppDispatch";
import { useAppSelector } from "./useAppSelector";
import { labsActions } from "../slices/labs";

export const isCanonicalShadownet = (network: Network): boolean =>
  network.name === SHADOWNET.name &&
  network.rpcUrl === SHADOWNET.rpcUrl &&
  network.tzktApiUrl === SHADOWNET.tzktApiUrl &&
  network.tzktExplorerUrl === SHADOWNET.tzktExplorerUrl &&
  network.buyTezUrl === SHADOWNET.buyTezUrl;

export const isTzelEnabled = (value: unknown): boolean => value === true;

export const useLabsSettings = () => ({
  tzelEnabled: useAppSelector(state => isTzelEnabled(state.labs.tzelEnabled)),
});

export const useIsTzelActive = () => {
  const { tzelEnabled } = useLabsSettings();
  const network = useSelectedNetwork();
  return tzelEnabled && isCanonicalShadownet(network);
};

export const useSetTzelEnabled = () => {
  const dispatch = useAppDispatch();
  return (enabled: boolean) => {
    dispatch(labsActions.setTzelEnabled(enabled));
  };
};

import { type Network, SHADOWNET } from "@maroni/tezos";

import { useSelectedNetwork } from "./network";
import { useAppDispatch } from "./useAppDispatch";
import { useAppSelector } from "./useAppSelector";
import { type PersistedTzelEncryptedSeed, labsActions } from "../slices/labs";

export const isCanonicalShadownet = (network: Network): boolean =>
  network.name.toLowerCase() === SHADOWNET.name && network.rpcUrl === SHADOWNET.rpcUrl;

export const useLabsSettings = () => useAppSelector(state => state.labs);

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

export const useSetTzelEndpoints = () => {
  const dispatch = useAppDispatch();
  return (proverUrl: string, detectionUrl: string) => {
    dispatch(labsActions.setTzelEndpoints({ proverUrl, detectionUrl }));
  };
};

export const useSetTzelEncryptedSeed = () => {
  const dispatch = useAppDispatch();
  return (encryptedSeed: PersistedTzelEncryptedSeed | null) => {
    dispatch(labsActions.setTzelEncryptedSeed(encryptedSeed));
  };
};

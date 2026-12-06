import { useSelectedNetwork } from "./network";
import { useAppDispatch } from "./useAppDispatch";
import { useAppSelector } from "./useAppSelector";
import { labsActions } from "../slices/labs";

export const useLabsSettings = () => useAppSelector(state => state.labs);

export const useIsTzelActive = () => {
  const { tzelEnabled } = useLabsSettings();
  const network = useSelectedNetwork();
  return tzelEnabled && network.name.toLowerCase() === "shadownet";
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

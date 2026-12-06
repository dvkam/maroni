import { useSelectedNetwork } from "./network";
import { useAppSelector } from "./useAppSelector";
import { DEFAULT_PROTOCOL_SETTINGS } from "../slices/protocolSettings";

export const useGetProtocolSettings = () => {
  const network = useSelectedNetwork();
  return useAppSelector(state => state.protocolSettings[network.name] ?? DEFAULT_PROTOCOL_SETTINGS);
};

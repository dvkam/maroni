import { useSelectedNetwork } from "./network";
import {
  DEFAULT_PROTOCOL_SETTINGS,
  type ProtocolSettings,
  queryKeys,
  useQueryCacheData,
} from "../queries";

export const useGetProtocolSettings = (): ProtocolSettings => {
  const network = useSelectedNetwork();
  const data = useQueryCacheData<ProtocolSettings>(queryKeys.protocolSettings(network));
  return data ?? DEFAULT_PROTOCOL_SETTINGS;
};

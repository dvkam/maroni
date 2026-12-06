import { type Network } from "@maroni/tezos";

import { useSelectedNetwork } from "./network";
import {
  DEFAULT_PROTOCOL_SETTINGS,
  type ProtocolSettings,
  queryKeys,
  useQueryCacheData,
} from "../queries";

export const useGetProtocolSettings = (preferredNetwork?: Network): ProtocolSettings => {
  const selectedNetwork = useSelectedNetwork();
  const network = preferredNetwork ?? selectedNetwork;
  const data = useQueryCacheData<ProtocolSettings>(queryKeys.protocolSettings(network));
  return data ?? DEFAULT_PROTOCOL_SETTINGS;
};

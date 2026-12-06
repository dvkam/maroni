import { useQuery } from "@tanstack/react-query";
import { type Network, getProtocolSettings } from "@maroni/tezos";

import { useSelectedNetwork } from "./network";
import {
  DEFAULT_PROTOCOL_SETTINGS,
  type ProtocolSettings,
  queryKeys,
  transformProtocolSettings,
  useQueryCacheData,
} from "../queries";

export const useGetProtocolSettings = (preferredNetwork?: Network): ProtocolSettings => {
  const selectedNetwork = useSelectedNetwork();
  const network = preferredNetwork ?? selectedNetwork;
  const cachedData = useQueryCacheData<ProtocolSettings>(queryKeys.protocolSettings(network));
  const shouldFetchAlternateNetwork =
    Boolean(preferredNetwork) &&
    preferredNetwork?.name !== selectedNetwork.name &&
    cachedData === undefined;

  const { data: fetchedData } = useQuery({
    queryKey: queryKeys.protocolSettings(network),
    queryFn: async () => transformProtocolSettings(await getProtocolSettings(network)),
    enabled: shouldFetchAlternateNetwork,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  return cachedData ?? fetchedData ?? DEFAULT_PROTOCOL_SETTINGS;
};

import { skipToken, useQuery } from "@tanstack/react-query";

import { useSelectedNetwork } from "./network";
import { DEFAULT_PROTOCOL_SETTINGS, type ProtocolSettings, queryKeys } from "../queries";

export const useGetProtocolSettings = (): ProtocolSettings => {
  const network = useSelectedNetwork();
  const { data } = useQuery<ProtocolSettings>({
    queryKey: queryKeys.protocolSettings(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  return data ?? DEFAULT_PROTOCOL_SETTINGS;
};

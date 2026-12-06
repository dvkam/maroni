import { useToast } from "@umami/components/ui";
import { WalletClient } from "@umami/state";
import { type PropsWithChildren, useEffect } from "react";

import { useHandleBeaconMessage } from "./useHandleBeaconMessage";

export const BeaconProvider = ({ children }: PropsWithChildren) => {
  const toast = useToast();

  const handleBeaconMessage = useHandleBeaconMessage();

  useEffect(() => {
    WalletClient.init()
      .then(() => WalletClient.connect(handleBeaconMessage))
      .catch((error: unknown) => {
        toast({
          status: "error",
          description: `Failed to connect to Beacon: ${error instanceof Error ? error.message : String(error)}`,
        });
      });
  });

  return children;
};

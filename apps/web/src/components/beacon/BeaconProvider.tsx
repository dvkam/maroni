import { WalletClient } from "@umami/state";
import { useCustomToast } from "@umami/utils";
import { type PropsWithChildren, useEffect, useRef } from "react";

import { useHandleBeaconMessage } from "./useHandleBeaconMessage";

export const BeaconProvider = ({ children }: PropsWithChildren) => {
  const toast = useCustomToast();
  const handleBeaconMessage = useHandleBeaconMessage();
  const toastRef = useRef(toast);
  const handleBeaconMessageRef = useRef(handleBeaconMessage);

  useEffect(() => {
    toastRef.current = toast;
    handleBeaconMessageRef.current = handleBeaconMessage;
  });

  useEffect(() => {
    let cancelled = false;

    WalletClient.init()
      .then(() => {
        if (cancelled) {
          return;
        }
        return WalletClient.connect(message => handleBeaconMessageRef.current(message));
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          toastRef.current({
            status: "error",
            description: `Failed to connect to Beacon: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      });

    return () => {
      cancelled = true;
      WalletClient.destroy().catch(() => {});
    };
  }, []);

  return children;
};

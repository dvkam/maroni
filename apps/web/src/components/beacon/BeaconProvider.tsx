import { WalletClient } from "@maroni/state";
import { useCustomToast } from "@maroni/utils";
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
        return WalletClient.connect(message => {
          if (cancelled) {
            return;
          }
          return handleBeaconMessageRef.current(message);
        });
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
    };
  }, []);

  return children;
};

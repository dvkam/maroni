import { BEACON_PEER_STORAGE_KEYS, WalletClient, hasStoredBeaconPeers } from "@maroni/state";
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
    let starting: Promise<void> | undefined;

    // The relay connection (node discovery, login, long-poll sync) is only useful once a dApp is
    // paired, so it starts when a peer is already stored, when another tab stores one, or when
    // the user starts pairing (WalletClient.addPeer calls this through registerLazyStart).
    const start = () => {
      starting ??= WalletClient.init()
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
          starting = undefined;
          throw error;
        });
      return starting;
    };

    const startAndReport = () => {
      start().catch((error: unknown) => {
        if (!cancelled) {
          toastRef.current({
            status: "error",
            description: `Failed to connect to Beacon: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      });
    };

    const unregister = WalletClient.registerLazyStart(start);
    if (hasStoredBeaconPeers()) {
      startAndReport();
    }

    const onStorage = (event: StorageEvent) => {
      if (
        (event.key === null || BEACON_PEER_STORAGE_KEYS.some(key => key === event.key)) &&
        hasStoredBeaconPeers()
      ) {
        startAndReport();
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      cancelled = true;
      unregister();
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return children;
};

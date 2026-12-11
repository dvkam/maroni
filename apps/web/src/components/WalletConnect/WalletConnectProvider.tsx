import { type NetworkType } from "@ecadlabs/beacon-wallet";
import { type WalletKitTypes } from "@reown/walletkit";
import { useDynamicModalContext } from "@maroni/components";
import {
  createWalletKit,
  useAsyncActionHandler,
  useAvailableNetworks,
  useToggleWcPeerListUpdated,
  walletKit,
} from "@maroni/state";
import { type Network, isEtherlinkMichelson } from "@maroni/tezos";
import { WalletConnectError, WcErrorCode, getWcErrorResponse, useCustomToast } from "@maroni/utils";
import { formatJsonRpcError } from "@walletconnect/jsonrpc-utils";
import { type SessionTypes } from "@walletconnect/types";
import {
  type PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from "react";

import { store } from "../../utils/store";
import { useHandleWcRequest } from "./useHandleWcRequest";

const WalletConnectContext = createContext<(() => Promise<void>) | undefined>(undefined);

const sessionStorageKey = "wc@2:client:0.3//session";
const pairingStorageKey = "wc@2:core:0.3//pairing";
const walletConnectDatabase = "WALLET_CONNECT_V2_INDEXED_DB";
const walletConnectStore = "keyvaluestorage";

const parseStoredArray = (stored: unknown): Record<string, unknown>[] => {
  try {
    const parsed: unknown = typeof stored === "string" ? JSON.parse(stored) : stored;
    return Array.isArray(parsed)
      ? parsed.filter(
          (item): item is Record<string, unknown> => typeof item === "object" && item !== null
        )
      : [];
  } catch {
    return [];
  }
};

const hasActiveSessions = (stored: unknown) => {
  const now = Date.now() / 1000;
  return parseStoredArray(stored).some(
    session => typeof session["expiry"] === "number" && session["expiry"] > now
  );
};

const hasActivePairings = (stored: unknown) => {
  const now = Date.now() / 1000;
  return parseStoredArray(stored).some(
    pairing =>
      pairing["active"] === true && typeof pairing["expiry"] === "number" && pairing["expiry"] > now
  );
};

const readIndexedDbEntries = (keys: string[]) =>
  new Promise<Record<string, unknown>>((resolve, reject) => {
    const open = indexedDB.open(walletConnectDatabase);
    open.onupgradeneeded = () => open.transaction?.abort();
    open.onerror = () => resolve({});
    open.onblocked = () => resolve({});
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (!db.objectStoreNames.contains(walletConnectStore)) {
          db.close();
          resolve({});
          return;
        }
        const store = db.transaction(walletConnectStore).objectStore(walletConnectStore);
        const results: Record<string, unknown> = {};
        let remaining = keys.length;
        for (const key of keys) {
          // WalletConnect's unstorage driver normalizes slashes to colons.
          const request = store.get(key.replace("//", ":"));
          request.onsuccess = () => {
            results[key] = request.result;
            remaining -= 1;
            if (remaining === 0) {
              db.close();
              resolve(results);
            }
          };
          request.onerror = () => {
            db.close();
            reject(request.error);
          };
        }
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });

const hasStoredWalletConnectSessions = async () => {
  try {
    if (
      hasActiveSessions(localStorage.getItem(sessionStorageKey)) ||
      hasActivePairings(localStorage.getItem(pairingStorageKey))
    ) {
      return true;
    }
  } catch {
    // IndexedDB may still have sessions or pairings even if localStorage is unavailable or corrupt.
  }
  try {
    if (typeof indexedDB.databases === "function") {
      const databases = await indexedDB.databases();
      if (!databases.some(database => database.name === walletConnectDatabase)) {
        return false;
      }
    }
    const entries = await readIndexedDbEntries([sessionStorageKey, pairingStorageKey]);
    return (
      hasActiveSessions(entries[sessionStorageKey]) || hasActivePairings(entries[pairingStorageKey])
    );
  } catch {
    return false;
  }
};

const etherlinkRejection = {
  code: WcErrorCode.UNSUPPORTED_CHAINS,
  message: "dApp connections are unavailable on Etherlink Michelson.",
};

const checkDappNetwork = () => {
  if (isEtherlinkMichelson(store.getState().networks.current)) {
    throw new WalletConnectError(etherlinkRejection.message, etherlinkRejection.code, null);
  }
};

export const WalletConnectProvider = ({ children }: PropsWithChildren) => {
  const initialization = useRef<Promise<void> | undefined>(undefined);
  const unsubscribe = useRef<(() => void) | undefined>(undefined);
  const mounted = useRef(false);
  const { handleAsyncAction } = useAsyncActionHandler();
  const { handleAsyncActionUnsafe } = useAsyncActionHandler();
  const { openWith, isOpen, canBeOverridden } = useDynamicModalContext();
  const toggleWcPeerListUpdated = useToggleWcPeerListUpdated();
  const toast = useCustomToast();

  const availableNetworks: Network[] = useAvailableNetworks();

  const handleWcRequest = useHandleWcRequest();

  const throwBusyWalletError = (dAppName: string, action: string) => {
    throw new WalletConnectError(
      `Rejected ${action} from dApp ${dAppName}. Wallet is busy waiting for user answer for the previous request`,
      WcErrorCode.WALLET_BUSY,
      null
    );
  };

  const onSessionProposal = useCallback(
    (proposal: WalletKitTypes.SessionProposal) =>
      handleAsyncActionUnsafe(async () => {
        checkDappNetwork();
        // dApp sends in the session proposal the required networks and the optional networks.
        // The response must contain all the required networks but Maroni supports just one per request.
        // So if the list of required networks is more than one or the required network is not supported, we can only reject the proposal.
        const requiredNetworks = Object.entries(proposal.params.requiredNamespaces)
          .map(([key, values]) => (key.includes(":") ? key : (values.chains ?? [])))
          .flat()
          .filter(Boolean);
        const optionalNetworks = Object.entries(proposal.params.optionalNamespaces)
          .map(([key, values]) => (key.includes(":") ? key : (values.chains ?? [])))
          .flat()
          .filter(Boolean);

        if (requiredNetworks.length !== 1) {
          throw new WalletConnectError(
            `Maroni supports only one network per request, got required networks: ${requiredNetworks}, optional networks: ${optionalNetworks}`,
            WcErrorCode.UNSUPPORTED_CHAINS,
            null
          );
        }
        const network = requiredNetworks[0] as NetworkType;
        const availablenetworks = availableNetworks.map(network => network.name);
        const networkName = network.split(":")[1];
        // the network contains a namespace, e.g. tezos:mainnet
        if (!networkName || !availablenetworks.includes(networkName)) {
          const availableNetworkNames = availableNetworks.map(network => `tezos:${network.name}`);
          throw new WalletConnectError(
            `The requested required network "${network}" is not supported. Available: ${availableNetworkNames}`,
            WcErrorCode.UNSUPPORTED_CHAINS,
            null
          );
        }

        if (isOpen && !canBeOverridden) {
          throwBusyWalletError(proposal.params.proposer.metadata.name, "session proposal");
        }

        const { SessionProposalModal } = await import("./SessionProposalModal");
        checkDappNetwork();
        await openWith(<SessionProposalModal network={network} proposal={proposal} />, {
          onClose: () =>
            handleAsyncAction(async () => {
              const reason = isEtherlinkMichelson(store.getState().networks.current)
                ? etherlinkRejection
                : (await import("@walletconnect/utils")).getSdkError("USER_REJECTED_METHODS");
              await walletKit.rejectSession({ id: proposal.id, reason });
            }),
        });
      }).catch(async error => {
        // dApp is waiting so we need to notify it
        const errorContext = getWcErrorResponse(error);
        console.warn("WC session proposal failed", errorContext, error, proposal);
        await walletKit.rejectSession({
          id: proposal.id,
          reason: {
            code: errorContext.code,
            message: errorContext.message,
          },
        });
      }),
    [
      handleAsyncAction,
      handleAsyncActionUnsafe,
      availableNetworks,
      isOpen,
      canBeOverridden,
      openWith,
    ]
  );

  const onSessionDelete = useCallback(
    (event: WalletKitTypes.SessionDelete) => {
      // by that time the session is already deleted from WalletKit so we cannot find the dApp name
      console.log("WC session deleted by peer dApp", event);
      toast({
        description: "WalletConnect session deleted by peer dApp",
        status: "info",
      });
      // now re-render peer list
      toggleWcPeerListUpdated();
    },
    [toast, toggleWcPeerListUpdated]
  );

  const onSessionRequest = useCallback(
    async (event: WalletKitTypes.SessionRequest) =>
      handleAsyncActionUnsafe(async () => {
        checkDappNetwork();
        const activeSessions: Record<string, SessionTypes.Struct> = walletKit.getActiveSessions();
        const session = activeSessions[event.topic];
        if (!session) {
          throw new WalletConnectError("Session not found", WcErrorCode.SESSION_NOT_FOUND, null);
        }
        if (isOpen && !canBeOverridden) {
          throwBusyWalletError(session.peer.metadata.name, "request");
        }
        toast({
          description: `Session request from dApp ${session.peer.metadata.name}`,
          status: "info",
        });
        await handleWcRequest(event, session);
      }).catch(async error => {
        const { id, topic } = event;
        const response = formatJsonRpcError(id, getWcErrorResponse(error));
        // dApp is waiting so we need to notify it
        await walletKit.respondSessionRequest({ topic, response });
      }),
    [handleAsyncActionUnsafe, handleWcRequest, isOpen, canBeOverridden, toast]
  );

  const handlers = useRef({
    onSessionProposal,
    onSessionRequest,
    onSessionDelete,
    toggleWcPeerListUpdated,
    handleAsyncAction,
  });
  useEffect(() => {
    handlers.current = {
      onSessionProposal,
      onSessionRequest,
      onSessionDelete,
      toggleWcPeerListUpdated,
      handleAsyncAction,
    };
  });

  const ensureWalletKit = useCallback(async () => {
    initialization.current ??= Promise.resolve()
      .then(createWalletKit)
      .catch(error => {
        initialization.current = undefined;
        throw error;
      });
    await initialization.current;

    if (!mounted.current || unsubscribe.current) {
      return;
    }

    const kit = walletKit;
    const proposal = (event: WalletKitTypes.SessionProposal) =>
      void handlers.current.onSessionProposal(event);
    const request = (event: WalletKitTypes.SessionRequest) =>
      void handlers.current.onSessionRequest(event);
    const deleteSession = (event: WalletKitTypes.SessionDelete) =>
      void handlers.current.onSessionDelete(event);
    kit.on("session_proposal", proposal);
    kit.on("session_request", request);
    kit.on("session_delete", deleteSession);
    unsubscribe.current = () => {
      kit.off("session_proposal", proposal);
      kit.off("session_request", request);
      kit.off("session_delete", deleteSession);
    };
    handlers.current.toggleWcPeerListUpdated();
  }, []);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    void hasStoredWalletConnectSessions().then(hasSessions => {
      if (hasSessions && !cancelled) {
        void handlers.current.handleAsyncAction(ensureWalletKit);
      }
    });
    return () => {
      cancelled = true;
      mounted.current = false;
      unsubscribe.current?.();
      unsubscribe.current = undefined;
    };
  }, [ensureWalletKit]);

  return <WalletConnectContext value={ensureWalletKit}>{children}</WalletConnectContext>;
};

export const useOnWalletConnect = () => {
  const { handleAsyncAction } = useAsyncActionHandler();
  const ensureWalletKit = useContext(WalletConnectContext);
  return (uri: string) =>
    handleAsyncAction(async () => {
      if (!ensureWalletKit) {
        throw new Error("WalletConnectProvider is required to pair");
      }
      checkDappNetwork();
      await ensureWalletKit();
      checkDappNetwork();
      await walletKit.pair({ uri });
    });
};

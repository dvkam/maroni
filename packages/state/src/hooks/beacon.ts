import {
  type ExtendedPeerInfo,
  type NetworkType,
  type PermissionInfo,
} from "@ecadlabs/beacon-wallet";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type RawPkh } from "@maroni/tezos";
import { useCustomToast } from "@maroni/utils";

import { useAppSelector } from "./useAppSelector";
import { WalletClient, parsePeerInfo } from "../beacon";
import { type DAppBeaconConnectionInfo, beaconActions } from "../slices";
import { useAppDispatch } from "./useAppDispatch";

/**
 * Returns connected account pkh & network by a given dAppId.
 *
 * @param dAppId - generated from dApp public key.
 */
export const useGetBeaconConnectionInfo = (
  dAppId: string
): DAppBeaconConnectionInfo | undefined => {
  const beaconConnections = useAppSelector(s => s.beacon);
  return beaconConnections[dAppId];
};

export const useGetBeaconPeersForAccounts = () => {
  const beaconConnections = useAppSelector(s => s.beacon);

  return (pkhs: RawPkh[]) => [
    ...new Set(
      Object.entries(beaconConnections)
        .filter(([_, connectionInfo]) => pkhs.includes(connectionInfo.accountPkh))
        .map(([dAppId, _]) => dAppId)
    ),
  ];
};

/**
 * Returns function for removing all connections from {@link beaconSlice}.
 */
export const useResetBeaconConnections = () => {
  const dispatch = useAppDispatch();
  return () => dispatch(beaconActions.reset());
};

/**
 * Returns function for adding connection info to {@link beaconSlice}.
 */
export const useAddBeaconConnection = () => {
  const dispatch = useAppDispatch();
  return (
    dAppId: string,
    accountPkh: RawPkh,
    networkType: NetworkType,
    scopes?: readonly string[]
  ) =>
    dispatch(
      beaconActions.addConnection({
        dAppId,
        accountPkh,
        networkType,
        ...(scopes === undefined ? {} : { scopes }),
      })
    );
};

/**
 * Returns function for removing connection from {@link beaconSlice}.
 */
export const useRemoveBeaconConnection = () => {
  const dispatch = useAppDispatch();
  return (dAppId: string) => dispatch(beaconActions.removeConnection(dAppId));
};

export const useBeaconPeers = () => {
  const query = useQuery({
    queryKey: ["beaconPeers"],
    queryFn: async () => {
      const beaconPeers: ExtendedPeerInfo[] = await WalletClient.getPeers();
      return beaconPeers;
    },
    initialData: [],
  });

  return { peers: query.data, refresh: query.refetch };
};

const BEACON_PERMISSIONS_QUERY_KEY = ["beaconPermissions"] as const;

/** What each connected Beacon dApp was granted, as the SDK stores it. */
export const useBeaconPermissions = () => {
  const query = useQuery({
    queryKey: BEACON_PERMISSIONS_QUERY_KEY,
    queryFn: async (): Promise<PermissionInfo[]> => WalletClient.getPermissions(),
    initialData: [],
  });

  return { permissions: query.data, refresh: query.refetch };
};

/**
 * Removes a dApp: its pairing and all its grants, including one left from an earlier connection
 * with another account.
 */
export const useRemoveBeaconPeer = () => {
  const { refresh } = useBeaconPeers();
  const queryClient = useQueryClient();
  const removeConnectionFromBeaconSlice = useRemoveBeaconConnection();

  return async (peerInfo: ExtendedPeerInfo) =>
    WalletClient.removePeer(peerInfo, true)
      .then(() => removeConnectionFromBeaconSlice(peerInfo.senderId))
      .finally(() => {
        void refresh();
        void queryClient.invalidateQueries({ queryKey: BEACON_PERMISSIONS_QUERY_KEY });
      });
};

/**
 * Removes one grant of a dApp that holds several, such as one left from an earlier connection
 * with another account. The dApp stays connected with the others.
 */
export const useRemoveBeaconGrant = () => {
  const queryClient = useQueryClient();
  const beaconConnections = useAppSelector(s => s.beacon);
  const addConnection = useAddBeaconConnection();
  const removeConnection = useRemoveBeaconConnection();

  return async ({ peerId, accountIdentifier }: { peerId: string; accountIdentifier: string }) => {
    let removed = false;
    try {
      await WalletClient.removePermission(accountIdentifier, peerId);
      removed = true;
      // Maroni's own record of the dApp names its latest account: keep it on a grant that
      // remains, so that it never brings back the removed one.
      const remaining = (await WalletClient.getPermissions())
        .filter(permission => permission.senderId === peerId)
        .toSorted((a, b) => b.connectedAt - a.connectedAt);
      const recorded = beaconConnections[peerId];
      const [latest] = remaining;
      const matching = remaining.find(
        permission =>
          permission.address === recorded?.accountPkh &&
          permission.network.type === recorded.networkType
      );
      const kept = matching ?? latest;
      if (recorded && kept) {
        addConnection(peerId, kept.address, kept.network.type, kept.scopes);
      } else if (recorded) {
        removeConnection(peerId);
      }
    } catch (error) {
      // Once removal succeeds, an unreadable SDK list cannot prove that the saved grant remains.
      if (removed) {
        removeConnection(peerId);
      }
      throw error;
    } finally {
      void queryClient.invalidateQueries({ queryKey: BEACON_PERMISSIONS_QUERY_KEY });
    }
  };
};

export const useRemoveBeaconPeerBySenderId = () => {
  const removePeer = useRemoveBeaconPeer();

  // Reads the stored peers at removal time: the cached list can still be the empty initial data.
  return async (senderId: string) => {
    const peers: ExtendedPeerInfo[] = await WalletClient.getPeers();
    return Promise.all(peers.filter(peerInfo => senderId === peerInfo.senderId).map(removePeer));
  };
};

/**
 * Removes what dApps were granted for the given accounts. A dApp whose latest connection is with
 * one of them is removed entirely; a dApp connected with another account loses only its grants
 * for them, left from earlier connections.
 */
export const useRemoveBeaconPeersByAccounts = () => {
  const getPeersForAccounts = useGetBeaconPeersForAccounts();
  const removePeerBySenderId = useRemoveBeaconPeerBySenderId();
  const queryClient = useQueryClient();

  return async (pkhs: RawPkh[]) => {
    const removedPeers = getPeersForAccounts(pkhs);
    await Promise.all(removedPeers.map(removePeerBySenderId));
    try {
      const leftover = (await WalletClient.getPermissions()).filter(
        permission =>
          pkhs.includes(permission.address) && !removedPeers.includes(permission.senderId)
      );
      await Promise.all(
        leftover.map(async permission =>
          WalletClient.removePermission(permission.accountIdentifier, permission.senderId)
        )
      );
    } catch (error) {
      // The accounts are gone either way; a grant left for one of them matches no signer.
      console.warn("Could not remove dApp grants of removed accounts", error);
    } finally {
      void queryClient.invalidateQueries({ queryKey: BEACON_PERMISSIONS_QUERY_KEY });
    }
  };
};

export const useAddPeer = () => {
  const { refresh } = useBeaconPeers();
  const toast = useCustomToast();

  return async (payload: string) =>
    import("@ecadlabs/beacon-wallet")
      .then(async ({ Serializer }) => new Serializer().deserialize(payload))
      .then(parsePeerInfo)
      .then(async peer =>
        WalletClient.addPeer({
          id: peer.id,
          type: peer.type,
          name: peer.name,
          publicKey: peer.publicKey,
          version: peer.version,
          ...(peer.icon !== undefined ? { icon: peer.icon } : {}),
          ...(peer.relayServer !== undefined ? { relayServer: peer.relayServer } : {}),
        })
      )
      .then(async () => refresh())
      .catch(() => {
        const description =
          "To connect, open the dApp’s connect menu and copy the QR code. Look for a Beacon or WalletConnect option.";
        const type = "info";

        toast.show
          ? toast.show({
              type,
              text1: description,
            })
          : toast({
              description,
              status: type,
            });
      });
};

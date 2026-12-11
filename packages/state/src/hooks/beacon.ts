import { type ExtendedPeerInfo, type NetworkType } from "@ecadlabs/beacon-wallet";
import { useQuery } from "@tanstack/react-query";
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
  return (dAppId: string, accountPkh: RawPkh, networkType: NetworkType) =>
    dispatch(beaconActions.addConnection({ dAppId, accountPkh, networkType }));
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

export const useRemoveBeaconPeer = () => {
  const { refresh } = useBeaconPeers();
  const removeConnectionFromBeaconSlice = useRemoveBeaconConnection();

  return async (peerInfo: ExtendedPeerInfo) =>
    WalletClient.removePeer(peerInfo, true)
      .then(() => removeConnectionFromBeaconSlice(peerInfo.senderId))
      .finally(() => void refresh());
};

export const useRemoveBeaconPeerBySenderId = () => {
  const removePeer = useRemoveBeaconPeer();

  // Reads the stored peers at removal time: the cached list can still be the empty initial data.
  return async (senderId: string) => {
    const peers: ExtendedPeerInfo[] = await WalletClient.getPeers();
    return Promise.all(peers.filter(peerInfo => senderId === peerInfo.senderId).map(removePeer));
  };
};

export const useRemoveBeaconPeersByAccounts = () => {
  const getPeersForAccounts = useGetBeaconPeersForAccounts();
  const removePeerBySenderId = useRemoveBeaconPeerBySenderId();

  return async (pkhs: RawPkh[]) => Promise.all(getPeersForAccounts(pkhs).map(removePeerBySenderId));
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

import { type ExtendedPeerInfo } from "@ecadlabs/beacon-wallet";

import { useBeaconPeers, useBeaconPermissions } from "../hooks/beacon";
import { useGetOwnedAccountSafe } from "../hooks/getAccountData";
import { useAppSelector } from "../hooks/useAppSelector";
import {
  type DappConnection,
  type DappConnectionSummary,
  beaconDappConnection,
  summarizeDappConnection,
} from "./dappConnections";

/** Returns a function that turns a connected dApp into what the connections lists show. */
export const useSummarizeDappConnection = () => {
  const getAccount = useGetOwnedAccountSafe();
  return (connection: DappConnection): DappConnectionSummary =>
    summarizeDappConnection(connection, { accountLabel: pkh => getAccount(pkh)?.label });
};

/** The paired Beacon dApps, each with what the connections lists show for it. */
export const useBeaconDappConnections = (): {
  peer: ExtendedPeerInfo;
  summary: DappConnectionSummary;
}[] => {
  const { peers } = useBeaconPeers();
  const { permissions } = useBeaconPermissions();
  const recorded = useAppSelector(s => s.beacon);
  const summarize = useSummarizeDappConnection();

  return peers.map(peer => ({
    peer,
    summary: summarize(beaconDappConnection(peer, permissions, recorded[peer.senderId])),
  }));
};

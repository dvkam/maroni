import {
  AspectRatio,
  Box,
  Center,
  Divider,
  Flex,
  Heading,
  IconButton,
  Image,
  Text,
} from "@maroni/components/ui";
import { type ExtendedPeerInfo } from "@ecadlabs/beacon-wallet";
import { useBeaconPeers, useGetBeaconConnectionInfo, useRemoveBeaconPeer } from "@maroni/state";
import { parsePkh } from "@maroni/tezos";
import { Fragment } from "react";

import { TrashIcon } from "../../assets/icons";
import { AddressPill } from "../../components/AddressPill/AddressPill";
import colors from "../../style/colors";

/**
 * Component displaying a list of connected dApps.
 *
 * Loads dApps data from {@link useBeaconPeers} hook & zips it with generated dAppIds.
 */
export const BeaconPeers = () => {
  const { peers } = useBeaconPeers();

  if (peers.length === 0) {
    return (
      <Box data-testid="beacon-peers-empty">
        <Divider />
        <Text marginTop="31px" color={colors.gray[400]} size="lg">
          Your dApps will appear here
        </Text>
      </Box>
    );
  }

  return (
    <Box data-testid="beacon-peers">
      {peers.map(peerInfo => (
        <Fragment key={peerInfo.senderId}>
          <Divider />
          <PeerRow peerInfo={peerInfo} />
        </Fragment>
      ))}
    </Box>
  );
};

/**
 * Component for displaying info about single connected dApp.
 *
 * @param peerInfo - peerInfo provided by beacon Api + computed dAppId.
 * @param onRemove - action for deleting dApp connection.
 */
const PeerRow = ({ peerInfo }: { peerInfo: ExtendedPeerInfo }) => {
  const removeBeaconPeer = useRemoveBeaconPeer();

  return (
    <Flex justifyContent="space-between" height="106px" data-testid="peer-row" paddingY="30px">
      <Flex>
        <AspectRatio width="48px" marginRight="16px" ratio={1}>
          <Image width="100%" {...(peerInfo.icon !== undefined ? { src: peerInfo.icon } : {})} />
        </AspectRatio>
        <Center alignItems="flex-start" flexDirection="column">
          <Heading marginBottom="6px" size="md">
            {peerInfo.name}
          </Heading>
          <StoredPeerInfo peerInfo={peerInfo} />
        </Center>
      </Flex>
      <Center>
        <IconButton
          aria-label="Remove Peer"
          icon=<TrashIcon />
          onClick={() => removeBeaconPeer(peerInfo)}
          size="xs"
          variant="circle"
        />
      </Center>
    </Flex>
  );
};

/**
 * Component for displaying additional info about connection with a dApp.
 *
 * Displays {@link AddressPill} with a connected account and network type,
 * if information about the connection is stored in {@link beaconSlice}.
 *
 * @param peerInfo - peerInfo provided by beacon Api + computed dAppId.
 */
const StoredPeerInfo = ({ peerInfo }: { peerInfo: ExtendedPeerInfo }) => {
  const connectionInfo = useGetBeaconConnectionInfo(peerInfo.senderId);

  if (!connectionInfo) {
    return null;
  }
  return (
    <Flex>
      <AddressPill marginRight="10px" address={parsePkh(connectionInfo.accountPkh)} />
      <Divider marginRight="10px" orientation="vertical" />
      <Text marginTop="2px" marginRight="4px" color={colors.gray[450]} fontWeight={650} size="sm">
        Network:
      </Text>
      <Text marginTop="2px" color={colors.white} data-testid="dapp-connection-network" size="sm">
        {connectionInfo.networkType.charAt(0).toUpperCase() +
          connectionInfo.networkType.slice(1).toLowerCase()}
      </Text>
    </Flex>
  );
};

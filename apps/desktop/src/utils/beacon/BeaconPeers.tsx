import {
  AspectRatio,
  Box,
  Button,
  Divider,
  Flex,
  Heading,
  Image,
  Text,
  VStack,
} from "@maroni/components/ui";
import {
  type DappGrantSummary,
  useBeaconDappConnections,
  useRemoveBeaconGrant,
  useRemoveBeaconPeer,
} from "@maroni/state";
import { Fragment } from "react";

import colors from "../../style/colors";

/**
 * Component displaying a list of connected dApps and what each of them was granted.
 */
export const BeaconPeers = () => {
  const connections = useBeaconDappConnections();
  const removeBeaconPeer = useRemoveBeaconPeer();
  const removeBeaconGrant = useRemoveBeaconGrant();

  if (connections.length === 0) {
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
      {connections.map(({ peer, summary }) => (
        <Fragment key={peer.senderId}>
          <Divider />
          <Flex gap="16px" data-testid="peer-row" paddingY="30px">
            <AspectRatio flex="0 0 auto" width="48px" ratio={1}>
              <Image width="100%" alt="" {...(summary.icon ? { src: summary.icon } : {})} />
            </AspectRatio>
            <Flex flex="1" flexDirection="column" gap="16px" minWidth="0">
              <Flex alignItems="center" justifyContent="space-between" gap="12px">
                <Box minWidth="0">
                  <Heading
                    overflowWrap="anywhere"
                    size="md"
                    // The shown name is cut to a bounded length; the full one stays reachable.
                    {...(summary.name === summary.fullName ? {} : { title: summary.fullName })}
                  >
                    {summary.name}
                  </Heading>
                </Box>
                <Button
                  flex="0 0 auto"
                  aria-label={`Disconnect ${summary.name}`}
                  onClick={() => removeBeaconPeer(peer)}
                  size="md"
                  variant="tertiary"
                >
                  Disconnect
                </Button>
              </Flex>
              {summary.grants.length === 0 ? (
                <Text color={colors.gray[400]} size="sm">
                  {summary.noGrants}
                </Text>
              ) : (
                <VStack as="ul" alignItems="flex-start" listStyleType="none" spacing="16px">
                  {summary.grants.map(grant => (
                    <GrantItem
                      key={grant.key}
                      dappName={summary.name}
                      grant={grant}
                      onRemove={accountIdentifier =>
                        removeBeaconGrant({ peerId: summary.peerId, accountIdentifier })
                      }
                    />
                  ))}
                </VStack>
              )}
            </Flex>
          </Flex>
        </Fragment>
      ))}
    </Box>
  );
};

type GrantItemProps = {
  dappName: string;
  grant: DappGrantSummary;
  onRemove: (accountIdentifier: string) => Promise<unknown>;
};

/**
 * One grant of a dApp: the account, the network, what the dApp may ask for and when it was
 * connected.
 */
const GrantItem = ({ dappName, grant, onRemove }: GrantItemProps) => {
  const { accountIdentifier } = grant;
  const account = grant.accountLabel ?? grant.shortAddress;

  return (
    <Box as="li" width="full" data-testid="dapp-grant">
      <Flex alignItems="center" justifyContent="space-between" gap="8px">
        <Text overflowWrap="anywhere" data-testid="dapp-grant-account" size="sm">
          {grant.accountLabel ? (
            <>
              <Text as="span" color={colors.white} fontWeight={650}>
                {grant.accountLabel}
              </Text>{" "}
              <Text as="span" color={colors.gray[400]}>
                {grant.shortAddress}
              </Text>
            </>
          ) : (
            <Text as="span" color={colors.white} fontWeight={650}>
              {grant.shortAddress}
            </Text>
          )}
        </Text>
        {accountIdentifier && (
          <Button
            flex="0 0 auto"
            aria-label={`Remove ${account} on ${grant.network} from ${dappName}`}
            onClick={() => onRemove(accountIdentifier)}
            size="sm"
            variant="ghost"
          >
            Remove
          </Button>
        )}
      </Flex>
      <Flex marginTop="4px">
        <Text marginRight="4px" color={colors.gray[450]} fontWeight={650} size="sm">
          Network:
        </Text>
        <Text color={colors.white} data-testid="dapp-connection-network" size="sm">
          {grant.network}
        </Text>
      </Flex>
      <Text marginTop="4px" color={colors.gray[400]} data-testid="dapp-grant-scopes" size="sm">
        {grant.scopes}
      </Text>
      {grant.connected && (
        <Text marginTop="4px" color={colors.gray[450]} data-testid="dapp-grant-connected" size="sm">
          {grant.connected}
        </Text>
      )}
    </Box>
  );
};

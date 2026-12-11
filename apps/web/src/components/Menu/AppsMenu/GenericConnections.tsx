import {
  Box,
  Button,
  Center,
  Divider,
  Flex,
  Heading,
  Image,
  Text,
  VStack,
} from "@maroni/components/ui";
import { useQuery } from "@tanstack/react-query";
import {
  type DappConnectionSummary,
  type DappGrantSummary,
  useBeaconDappConnections,
  useDisconnectWalletConnectPeer,
  useGetWcPeerListToggle,
  useRemoveBeaconGrant,
  useRemoveBeaconPeer,
  useSummarizeDappConnection,
  walletConnectDappConnection,
  walletKit,
} from "@maroni/state";

import { CodeSandboxIcon } from "../../../assets/icons";
import { useColor } from "../../../styles/useColor";
import { EmptyMessage } from "../../EmptyMessage";

export const GenericConnections = () => {
  // TODO: remove this once we have a proper way to subscribe to wc peer list updates
  const isUpdated = useGetWcPeerListToggle();

  const beaconConnections = useBeaconDappConnections();
  const summarize = useSummarizeDappConnection();
  const removeBeaconPeer = useRemoveBeaconPeer();
  const removeBeaconGrant = useRemoveBeaconGrant();
  const disconnectWalletConnectPeer = useDisconnectWalletConnectPeer();
  const { data: wcSessions } = useQuery({
    queryKey: ["wcPeers", isUpdated],
    queryFn: () => (typeof walletKit === "undefined" ? {} : walletKit.getActiveSessions()),
    initialData: {},
  });
  const wcConnections = Object.values(wcSessions).map(session => ({
    topic: session.topic,
    summary: summarize(walletConnectDappConnection(session)),
  }));

  if (beaconConnections.length === 0 && wcConnections.length === 0) {
    return (
      <EmptyMessage
        alignItems="flex-start"
        marginTop="40px"
        data-testid="beacon-peers-empty"
        subtitle="No Apps to show"
        title="Your Apps will appear here..."
      />
    );
  }

  return (
    <VStack
      alignItems="flex-start"
      gap="24px"
      marginTop="24px"
      data-testid="beacon-peers"
      divider=<Divider />
      spacing="0"
    >
      {beaconConnections.map(({ peer, summary }) => (
        <PeerRow
          key={peer.id}
          onDisconnect={() => removeBeaconPeer(peer)}
          onRemoveGrant={accountIdentifier =>
            removeBeaconGrant({ peerId: summary.peerId, accountIdentifier })
          }
          summary={summary}
        />
      ))}
      {wcConnections.map(({ topic, summary }) => (
        <PeerRow
          key={topic}
          onDisconnect={async () => {
            const { getSdkError } = await import("@walletconnect/utils");
            return disconnectWalletConnectPeer({
              topic,
              reason: getSdkError("USER_DISCONNECTED"),
            });
          }}
          summary={summary}
        />
      ))}
    </VStack>
  );
};

type PeerRowProps = {
  summary: DappConnectionSummary;
  onDisconnect: () => Promise<unknown>;
  onRemoveGrant?: (accountIdentifier: string) => Promise<unknown>;
};

const PeerRow = ({ summary, onDisconnect, onRemoveGrant }: PeerRowProps) => {
  const color = useColor();

  return (
    <Flex alignItems="flex-start" gap="12px" width="full" data-testid="peer-row">
      <Center flex="0 0 auto" width="60px" height="60px">
        {summary.icon ? (
          <Image boxSize="60px" borderRadius="50%" objectFit="cover" alt="" src={summary.icon} />
        ) : (
          <CodeSandboxIcon width="36px" height="36px" />
        )}
      </Center>
      <Flex flex="1" flexDirection="column" gap="12px" minWidth="0">
        <Flex alignItems="center" justifyContent="space-between" gap="12px" minHeight="60px">
          <Box minWidth="0">
            <Heading
              color={color("900")}
              overflowWrap="anywhere"
              size="lg"
              // The shown name is cut to a bounded length; the full one stays reachable.
              {...(summary.name === summary.fullName ? {} : { title: summary.fullName })}
            >
              {summary.name}
            </Heading>
            {summary.domain && (
              <Text marginTop="4px" color={color("600")} data-testid="dapp-domain" size="sm">
                {summary.domain}
              </Text>
            )}
          </Box>
          <Button
            flex="0 0 auto"
            width="auto"
            padding="0 16px"
            aria-label={`Disconnect ${summary.name}`}
            onClick={onDisconnect}
            size="md"
            variant="tertiary"
          >
            Disconnect
          </Button>
        </Flex>
        {summary.grants.length === 0 ? (
          <Text color={color("700")} size="sm">
            {summary.noGrants}
          </Text>
        ) : (
          <VStack as="ul" alignItems="flex-start" listStyleType="none" spacing="16px">
            {summary.grants.map(grant => (
              <GrantItem
                key={grant.key}
                dappName={summary.name}
                grant={grant}
                {...(onRemoveGrant ? { onRemove: onRemoveGrant } : {})}
              />
            ))}
          </VStack>
        )}
      </Flex>
    </Flex>
  );
};

type GrantItemProps = {
  dappName: string;
  grant: DappGrantSummary;
  onRemove?: (accountIdentifier: string) => Promise<unknown>;
};

const GrantItem = ({ dappName, grant, onRemove }: GrantItemProps) => {
  const color = useColor();
  const account = grant.accountLabel ?? grant.shortAddress;
  const { accountIdentifier } = grant;

  return (
    <Box as="li" width="full" data-testid="dapp-grant">
      <Flex alignItems="center" justifyContent="space-between" gap="8px">
        <Text overflowWrap="anywhere" data-testid="dapp-grant-account" size="sm">
          {grant.accountLabel ? (
            <>
              <Text as="span" fontWeight={600}>
                {grant.accountLabel}
              </Text>{" "}
              <Text as="span" color={color("600")}>
                {grant.shortAddress}
              </Text>
            </>
          ) : (
            <Text as="span" fontWeight={600}>
              {grant.shortAddress}
            </Text>
          )}
        </Text>
        {onRemove && accountIdentifier && (
          <Button
            flex="0 0 auto"
            width="auto"
            aria-label={`Remove ${account} on ${grant.network} from ${dappName}`}
            onClick={() => onRemove(accountIdentifier)}
            size="md"
            variant="ghost"
          >
            Remove
          </Button>
        )}
      </Flex>
      <Flex marginTop="4px">
        <Text marginRight="4px" fontWeight={600} size="sm">
          Network:
        </Text>
        <Text data-testid="dapp-connection-network" size="sm">
          {grant.network}
        </Text>
      </Flex>
      <Text marginTop="4px" color={color("700")} data-testid="dapp-grant-scopes" size="sm">
        {grant.scopes}
      </Text>
      {grant.connected && (
        <Text marginTop="4px" color={color("600")} data-testid="dapp-grant-connected" size="sm">
          {grant.connected}
        </Text>
      )}
    </Box>
  );
};

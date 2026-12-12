import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useImplicitAccounts, useSelectNetwork, useSelectableNetworks } from "@maroni/state";
import {
  type EtherlinkMichelsonNetwork,
  getEtherlinkMichelsonNetwork,
  networkLabel,
  networkSelectionId,
  readEtherlinkMichelsonAlias,
  readEtherlinkMichelsonBalance,
  supportsEtherlinkMichelsonAddress,
} from "@maroni/tezos";
import { useId, useState } from "react";

import { Box, Button, Flex, Heading, Select, Text, VStack } from "../ui";

const ReceiveAddress = ({
  label,
  address,
  account,
}: {
  label: string;
  address: string;
  account: string;
}) => {
  const [feedback, setFeedback] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setFeedback("Copied");
    } catch {
      setFeedback("Select the address to copy it.");
    }
  };
  return (
    <Box>
      <Text fontWeight="600">{label}</Text>
      <Flex alignItems="center" flexWrap="wrap" gap="8px">
        <code style={{ overflowWrap: "anywhere" }}>{address}</code>
        <Button
          aria-label={`Copy ${label} for ${account}`}
          onClick={() => void copy()}
          size="sm"
          variant="secondary"
        >
          Copy
        </Button>
        <Text role="status" size="sm">
          {feedback}
        </Text>
      </Flex>
    </Box>
  );
};

const EtherlinkAccount = ({
  label,
  address,
  network,
  canReceive,
}: {
  label: string;
  address: string;
  network: EtherlinkMichelsonNetwork;
  canReceive: boolean;
}) => {
  const supported = supportsEtherlinkMichelsonAddress(address);
  const [showAlias, setShowAlias] = useState(false);
  const query = useQuery({
    queryKey: ["etherlink-michelson-balance", network.rpcUrl, network.chainId, address],
    queryFn: async ({ signal }) => readEtherlinkMichelsonBalance(network, address, signal),
    enabled: supported,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
    retry: false,
  });
  const alias = useQuery({
    queryKey: ["etherlink-michelson-alias", network.evmRpcUrl, network.evmChainId, address],
    queryFn: async ({ signal }) => readEtherlinkMichelsonAlias(network, address, signal),
    enabled: canReceive && query.isSuccess && showAlias,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
    retry: false,
  });

  return (
    <VStack
      alignItems="stretch"
      gap="12px"
      border="1px solid currentColor"
      borderRadius="12px"
      padding="16px"
    >
      <Heading size="md">{label}</Heading>
      {!supported && <Text>Maroni does not support this account type on Etherlink Michelson.</Text>}
      {supported && query.isPending && <Text role="status">Checking the Etherlink balance…</Text>}
      {supported && query.isError && (
        <>
          <Text role="alert">{query.error.message}</Text>
          <Button
            aria-label={`Retry balance for ${label}`}
            onClick={() => void query.refetch()}
            size="sm"
            variant="secondary"
          >
            Retry
          </Button>
        </>
      )}
      {!query.isError && query.data && (
        <>
          <Text fontWeight="600">{formatBalance(query.data)} XTZ</Text>
          {canReceive ? (
            <>
              <ReceiveAddress
                label="Michelson receiving address"
                address={address}
                account={label}
              />
              {!showAlias && (
                <Button
                  aria-label={`Show derived EVM alias for ${label}`}
                  onClick={() => setShowAlias(true)}
                  size="sm"
                  variant="secondary"
                >
                  Show derived EVM alias
                </Button>
              )}
              {showAlias && alias.isPending && (
                <Text role="status">Checking the Etherlink alias…</Text>
              )}
              {showAlias && (alias.isError || alias.data === null) && (
                <Text role="status">The Etherlink alias is unavailable.</Text>
              )}
              {showAlias && alias.isSuccess && alias.data && (
                <>
                  <Text fontWeight="600">Derived Etherlink EVM alias</Text>
                  <code style={{ overflowWrap: "anywhere" }}>{alias.data}</code>
                  <Text size="sm">
                    For identification only. Receiving at this alias requires verified forwarding.
                  </Text>
                </>
              )}
            </>
          ) : (
            <Text>Switch to Tezos and verify your recovery phrase before receiving funds.</Text>
          )}
        </>
      )}
    </VStack>
  );
};

const formatBalance = (mutez: string): string => {
  const digits = mutez.padStart(7, "0");
  const fraction = digits.slice(-6).replace(/0+$/, "");
  const whole = BigInt(digits.slice(0, -6)).toLocaleString("en-US");
  return fraction ? `${whole}.${fraction}` : whole;
};

export default function EtherlinkAccounts({ network }: { network: EtherlinkMichelsonNetwork }) {
  const networkPickerId = useId();
  const verifiedNetwork = getEtherlinkMichelsonNetwork(network.name);
  const queryClient = useQueryClient();
  const accounts = useImplicitAccounts();
  const networks = useSelectableNetworks();
  const selectNetwork = useSelectNetwork();

  return (
    <VStack
      alignItems="stretch"
      gap="20px"
      maxWidth="720px"
      minHeight="100dvh"
      marginX="auto"
      padding="20px"
    >
      <Box>
        <Heading size="xl">{verifiedNetwork?.label ?? "Etherlink Michelson"}</Heading>
        <Text>
          Read only. Maroni can show XTZ balances and receive addresses here. Sending and
          withdrawals are unavailable in Maroni. Token balances and activity history are also
          unavailable.
        </Text>
      </Box>
      <Box maxWidth="430px">
        <label htmlFor={networkPickerId}>Network</label>
        <Select
          id={networkPickerId}
          marginTop="4px"
          width="100%"
          onChange={event => selectNetwork(event.target.value)}
          value={networkSelectionId(network)}
        >
          {!verifiedNetwork && (
            <option value={networkSelectionId(network)} disabled>
              Unavailable network
            </option>
          )}
          {networks.map(item => (
            <option key={networkSelectionId(item)} value={networkSelectionId(item)}>
              {networkLabel(item)}
            </option>
          ))}
        </Select>
      </Box>
      {!verifiedNetwork && (
        <Text role="alert">
          This saved Etherlink network is unavailable. Select a network to continue.
        </Text>
      )}
      {verifiedNetwork && accounts.length > 0 && (
        <Button
          alignSelf="flex-start"
          variant="secondary"
          size="sm"
          onClick={() => {
            void queryClient.invalidateQueries({
              queryKey: [
                "etherlink-michelson-balance",
                verifiedNetwork.rpcUrl,
                verifiedNetwork.chainId,
              ],
            });
          }}
        >
          Refresh balances
        </Button>
      )}
      {verifiedNetwork &&
        accounts.map(account => (
          <EtherlinkAccount
            key={`${verifiedNetwork.chainId}:${account.address.pkh}`}
            network={verifiedNetwork}
            canReceive={account.type !== "mnemonic" || account.isVerified}
            address={account.address.pkh}
            label={account.label}
          />
        ))}
    </VStack>
  );
}

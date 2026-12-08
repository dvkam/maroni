import {
  AspectRatio,
  Box,
  Divider,
  Flex,
  type FlexProps,
  Heading,
  Image,
  Text,
} from "@maroni/components/ui";
import { Link } from "@tanstack/react-router";
import { useAddressKind } from "@maroni/components";
import { type Account, fullId, sortedByLastUpdate, thumbnailUri } from "@maroni/core";
import { usePrefetchOperations } from "@maroni/data-polling";
import { useGetAccountBalance, useGetAccountDelegate, useGetAccountNFTs } from "@maroni/state";
import { formatPkh, getAddressSchemeBadge, getIPFSurl, prettyTezAmount } from "@maroni/tezos";
import { type ReactNode, useCallback, useContext } from "react";

import { AccountTileIcon } from "./AccountTileIcon";
import colors from "../../style/colors";
import { SelectedAccountContext } from "../../views/home/SelectedAccountContext";
import { color as identiconColor } from "../Identicon";

export const AccountTileBase = ({
  icon,
  leftElement,
  rightElement,
  ...flexProps
}: {
  icon: ReactNode;
  leftElement: ReactNode;
  rightElement: ReactNode;
} & FlexProps) => (
  <Flex
    alignItems="center"
    height="90px"
    marginBottom="16px"
    padding="16px"
    border={`1px solid ${colors.gray[800]}`}
    borderRadius="16px"
    data-testid="account-tile-base"
    {...flexProps}
  >
    {icon}
    <Flex alignItems="center" justifyContent="space-between" flex={1}>
      {leftElement}
      {rightElement}
    </Flex>
  </Flex>
);

export const LabelAndAddress = ({ label, pkh }: { label: string | null; pkh: string }) => {
  const schemeBadge = getAddressSchemeBadge(pkh);
  return (
    <Box margin={4} data-testid="account-identifier">
      {label && (
        <Flex alignItems="center" flexWrap="wrap" gap="6px">
          <Heading size="md">{label}</Heading>
          {schemeBadge && (
            <Text
              as="span"
              padding="2px 7px"
              color={schemeBadge.kind === "post_quantum" ? colors.orangeL : colors.gray[300]}
              fontSize="11px"
              fontWeight={600}
              lineHeight="1.2"
              background={
                schemeBadge.kind === "post_quantum" ? "rgba(255, 138, 0, 0.14)" : colors.gray[800]
              }
              borderRadius="999px"
              data-testid="address-scheme-badge"
            >
              {schemeBadge.label}
            </Text>
          )}
        </Flex>
      )}
      <Flex alignItems="center" gap="6px">
        <Text color="text.dark" data-testid="short-address" size="sm">
          {formatPkh(pkh)}
        </Text>
        {!label && schemeBadge && (
          <Text
            as="span"
            padding="2px 7px"
            color={schemeBadge.kind === "post_quantum" ? colors.orangeL : colors.gray[300]}
            fontSize="11px"
            fontWeight={600}
            lineHeight="1.2"
            background={
              schemeBadge.kind === "post_quantum" ? "rgba(255, 138, 0, 0.14)" : colors.gray[800]
            }
            borderRadius="999px"
            data-testid="address-scheme-badge"
          >
            {schemeBadge.label}
          </Text>
        )}
      </Flex>
    </Box>
  );
};

const MAX_NFT_COUNT = 7;

const accountIconGradientColor = (account: Account) => {
  switch (account.type) {
    case "mnemonic":
    case "secret_key":
      return identiconColor(account.address.pkh);
    case "ledger":
    case "multisig":
      return colors.gray[450];
    case "social":
      switch (account.idp) {
        case "facebook":
          return "#1977F2";
        case "google":
        case "reddit":
          return "#EA4335";
        case "email":
        case "twitter":
          return colors.gray[450];
        case "apple":
          throw new Error("Apple auth is not supported yet");
      }
  }
};

export const accountIconGradient = ({
  account,
  radius,
  left = "0px",
  top = "0px",
  mainBackgroundColor = colors.gray[900],
  opacity = "60", // hex value string
}: {
  account: Account;
  radius: string;
  left?: string;
  top?: string;
  mainBackgroundColor?: string;
  opacity?: string;
}) => {
  let color = accountIconGradientColor(account);

  color += opacity;

  return `radial-gradient(circle farthest-side at ${left} ${top}, ${color} 0%, ${color} ${
    parseInt(radius) / 4
  }px, transparent ${radius}), ${mainBackgroundColor}`;
};

export const AccountTile = ({ account }: { account: Account }) => {
  const pkh = account.address.pkh;
  const { selectedAccount, selectAccount } = useContext(SelectedAccountContext);
  const isSelected = selectedAccount?.address.pkh === pkh;
  const addressKind = useAddressKind(account.address);
  const balance = useGetAccountBalance()(pkh);
  const currentDelegate = useGetAccountDelegate()(pkh);
  const nfts = sortedByLastUpdate(useGetAccountNFTs()(pkh));
  const prefetchOperations = usePrefetchOperations();
  const handlePrefetch = useCallback(() => {
    prefetchOperations([account]);
  }, [account, prefetchOperations]);

  return (
    <Box
      zIndex={2}
      background={accountIconGradient({
        left: "-10px",
        top: "-10px",
        account,
        radius: nfts.length > 0 ? "120px" : "100px",
      })}
      borderWidth="1px"
      borderStyle="solid"
      borderColor={isSelected ? colors.orangeL : colors.gray[900]}
      borderRadius="8px"
      _hover={{
        borderColor: isSelected ? colors.orangeL : colors.gray[700],
      }}
      cursor="pointer"
      data-testid="account-tile-container"
      data-maroni-control={`Select account: ${account.label} (${pkh})`}
      onClick={() => selectAccount(account)}
      onFocus={handlePrefetch}
      onMouseEnter={handlePrefetch}
      paddingX="21px"
    >
      <AccountTileBase
        align="bottom"
        marginBottom={0}
        padding={0}
        border="none"
        data-testid={`account-tile-${pkh}` + (isSelected ? "-selected" : "")}
        icon=<AccountTileIcon account={account} size="lg" />
        leftElement=<LabelAndAddress label={addressKind.label} pkh={pkh} />
        rightElement={
          <Flex flexDirection="column">
            {balance && (
              <Heading alignSelf="flex-end" data-testid="balance" size="md">
                {prettyTezAmount(balance)}
              </Heading>
            )}
            <Text
              align="right"
              color={colors.gray[450]}
              fontWeight={700}
              data-testid="is-delegated"
              size="sm"
            >
              {/* crutch to make some the same padding at the top */}
              {/* TODO: split it into separate components instead of right/left elements */}
              {currentDelegate ? "Delegated" : <>&nbsp;</>}
            </Text>
          </Flex>
        }
      />
      {nfts.length > 0 && (
        <Flex flexDirection="column" data-testid="nfts-list">
          <Divider />
          <Flex marginY="21px">
            {nfts.slice(0, MAX_NFT_COUNT).map((nft, i) => {
              const url = getIPFSurl(thumbnailUri(nft));

              if (i === MAX_NFT_COUNT - 1) {
                return (
                  <Link
                    key="last"
                    data-testid="show-more-nfts-link"
                    search={{ accounts: [pkh] }}
                    to="/nfts"
                  >
                    <Box
                      height="32px"
                      marginLeft="4px"
                      background={colors.gray[600]}
                      borderRadius="4px"
                    >
                      <Text align="center" width="32px" color={colors.gray[450]} fontWeight={700}>
                        ...
                      </Text>
                    </Box>
                  </Link>
                );
              }
              return (
                <Link
                  key={fullId(nft)}
                  data-testid="nft-link"
                  params={{ ownerPkh: pkh, nftId: fullId(nft) }}
                  to="/home/$ownerPkh/$nftId"
                >
                  <AspectRatio width="32px" height="32px" marginLeft={i > 0 ? "4px" : 0} ratio={1}>
                    <Image borderRadius="4px" {...(url !== undefined ? { src: url } : {})} />
                  </AspectRatio>
                </Link>
              );
            })}
          </Flex>
        </Flex>
      )}
    </Box>
  );
};

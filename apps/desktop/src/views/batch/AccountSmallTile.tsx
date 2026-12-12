import { Flex, type FlexProps, Heading, Text } from "@maroni/components/ui";
import { type Account } from "@maroni/core";
import { useGetAccountBalance } from "@maroni/state";
import { formatPkh, prettyTezAmount } from "@maroni/tezos";

import { AccountTileIcon } from "../../components/AccountTile/AccountTileIcon";
import colors from "../../style/colors";

/**
 * Component used to display account info for batched transactions.
 *
 * Tile contains icon, account name, address and balance.
 *
 * @param account - Implicit or Multisig account.
 * @param flexProps - Flex properties to define component style.
 */
export const AccountSmallTile = ({ account, ...flexProps }: { account: Account } & FlexProps) => {
  const balance = useGetAccountBalance()(account.address.pkh);

  return (
    <Flex alignItems="space-between" data-testid="account-small-tile" {...flexProps}>
      <AccountTileIcon account={account} size="sm" />
      {/* A long name gives way first, ending in an ellipsis with the whole name on hover; the
          address and the balance keep their width. */}
      <Flex alignSelf="center" minWidth={0} height="20px" marginLeft="12px">
        <Heading
          overflow="hidden"
          minWidth={0}
          marginRight="10px"
          whiteSpace="nowrap"
          textOverflow="ellipsis"
          data-testid="account-small-tile-label"
          size="sm"
          title={account.label}
        >
          {account.label}
        </Heading>
        <Text
          flexShrink={0}
          marginRight="35px"
          color={colors.gray[300]}
          data-testid="account-small-tile-pkh"
          size="xs"
        >
          {formatPkh(account.address.pkh)}
        </Text>
        {balance && (
          <Heading
            flexShrink={0}
            whiteSpace="nowrap"
            data-testid="account-small-tile-balance"
            size="sm"
          >
            {prettyTezAmount(balance)}
          </Heading>
        )}
      </Flex>
    </Flex>
  );
};

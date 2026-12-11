import { Flex, Text } from "@maroni/components/ui";
import { type SocialAccount } from "@maroni/core";
import { useGetAccountBalance } from "@maroni/state";
import { formatPkh, prettyTezAmount } from "@maroni/tezos";

import styles from "./SocialKeyBackup.module.css";
import { useBackupColors } from "./useBackupColors";
import { AccountDescription, AccountTileWrapper } from "../AccountTile";
import { AccountTileIcon } from "../AccountTile/AccountTileIcon";

/**
 * The account a dialog is about: avatar, name, sign-in, short address and, when asked, balance.
 * Address and balance wrap as whole items, so on a narrow screen the balance takes its own line.
 */
export const AccountSummary = ({
  account,
  showBalance = false,
}: {
  account: SocialAccount;
  showBalance?: boolean;
}) => {
  const colors = useBackupColors();
  const balance = useGetAccountBalance()(account.address.pkh);

  return (
    <Flex
      alignItems="center"
      gap="12px"
      padding="12px 14px"
      background={colors.chip}
      borderRadius="22px"
      data-testid="account-summary"
    >
      <AccountTileWrapper>
        <AccountTileIcon account={account} />
      </AccountTileWrapper>
      <Flex flex="1" flexDirection="column" gap="2px" minWidth={0}>
        <Text
          overflow="hidden"
          fontWeight="600"
          whiteSpace="nowrap"
          textOverflow="ellipsis"
          data-testid="account-name"
          size="md"
          title={account.label}
        >
          {account.label}
        </Text>
        <AccountDescription color={colors.muted} account={account} />
        <Flex alignItems="baseline" flexWrap="wrap" columnGap="12px">
          <Text
            className={styles["mono"]}
            color={colors.muted}
            fontSize="12px"
            data-testid="account-summary-address"
          >
            {formatPkh(account.address.pkh)}
          </Text>
          {showBalance && balance && (
            <Text
              className={styles["tabular"]}
              color={colors.text}
              fontWeight="600"
              data-testid="account-summary-balance"
              size="sm"
            >
              {prettyTezAmount(balance)}
            </Text>
          )}
        </Flex>
      </Flex>
    </Flex>
  );
};

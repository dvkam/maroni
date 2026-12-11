import { Box, Flex } from "@maroni/components/ui";
import { useGetAccountAllTokens } from "@maroni/state";

import { AccountTokens } from "./AccountTokens";
import { AssetSearchButton } from "../../components/AssetSearch/AssetSearchButton";
import { NoTokens } from "../../components/NoItems";
import { TopBar } from "../../components/TopBar";
import { useAccountsFilter } from "../../components/useAccountsFilter";

/**
 * A token row costs about 29 elements, so past this many rows across the shown accounts the
 * tables alone pass 2,000 elements. More rows render only those on screen; fewer render all.
 */
export const TOKENS_WINDOW_THRESHOLD = 70;

export const TokensPage = () => {
  const { accountsFilter, selectedAccounts } = useAccountsFilter();

  const getTokens = useGetAccountAllTokens();

  const accountsWithTokens = selectedAccounts
    .map(account => [account, getTokens(account.address.pkh)] as const)
    .filter(([, tokens]) => tokens.length > 0);
  const isWindowed =
    accountsWithTokens.reduce((total, [, tokens]) => total + tokens.length, 0) >
    TOKENS_WINDOW_THRESHOLD;

  return (
    <Flex flexDirection="column" height="100%">
      <TopBar actions=<AssetSearchButton /> title="Tokens" />
      {accountsFilter}
      {accountsWithTokens.length === 0 ? (
        <NoTokens size="lg" />
      ) : (
        <Box overflowY="auto">
          {accountsWithTokens.map(([account, tokens]) => (
            <AccountTokens
              key={account.address.pkh}
              account={account}
              isWindowed={isWindowed}
              tokens={tokens}
            />
          ))}
        </Box>
      )}
    </Flex>
  );
};

import {
  Box,
  Button,
  Center,
  Flex,
  Image,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
} from "@maroni/components/ui";
import {
  type Account,
  type FA12TokenBalance,
  type FA2TokenBalance,
  type ImplicitAccount,
  type NFTBalance,
} from "@maroni/core";
import { useGetOperations } from "@maroni/data-polling";
import {
  useGetAccountUnstakeRequests,
  useGetPendingMultisigOperations,
  useSelectedNetwork,
} from "@maroni/state";
import { useState } from "react";

import { EarnTab } from "./EarnTab";
import { MultisigPendingOperations } from "./MultisigPendingOperations";
import { NFTsGrid } from "./NFTsGrid";
import { OperationListDisplay } from "./OperationListDisplay";
import { PendingUnstakeRequests } from "./PendingUnstakeRequests";
import { TokenList } from "./TokenList";
import { ExternalLinkIcon } from "../../../assets/icons";
import colors from "../../../style/colors";
import { ExternalLink } from "../../ExternalLink";
import { OperationTileContext } from "../../OperationTile";
import { SmallTab } from "../../SmallTab";

const assetTabs = { pending: 0, operations: 1, nfts: 2, tokens: 3, earn: 4 };

/**
 * Component that displays account assets in the account drawer
 *
 * @param tokens - account tokens
 * @param nfts - account NFTs
 * @param account - selected account in the drawer
 * @param delegation - delegation info if exists
 */
export const AssetsPanel = ({
  tokens,
  nfts,
  account,
}: {
  tokens: Array<FA12TokenBalance | FA2TokenBalance>;
  nfts: Array<NFTBalance>;
  account: Account;
}) => {
  const getPendingOperations = useGetPendingMultisigOperations();
  const hasPendingMultisigOperations =
    account.type === "multisig" && getPendingOperations(account).length > 0;
  const hasPendingUnstakeRequests = useGetAccountUnstakeRequests(account.address.pkh).length > 0;
  const showPendingTab = hasPendingMultisigOperations || hasPendingUnstakeRequests;
  const [selectedTab, setSelectedTab] = useState(
    showPendingTab ? assetTabs.pending : assetTabs.operations
  );
  if (!showPendingTab && selectedTab === assetTabs.pending) {
    setSelectedTab(assetTabs.operations);
  }

  const network = useSelectedNetwork();
  const { operations, isFirstLoad: isLoading } = useGetOperations([account]);

  return (
    <Tabs
      flexDirection="column"
      display="flex"
      width="100%"
      marginTop="60px"
      index={selectedTab}
      onChange={setSelectedTab}
      data-testid="asset-panel"
    >
      <TabList justifyContent="space-between" data-testid="asset-panel-tablist">
        <Flex>
          {showPendingTab && (
            <SmallTab index={assetTabs.pending} data-testid="account-card-pending-tab">
              <Text>Pending</Text>
              <Box
                width="6px"
                height="6px"
                marginTop="-7px"
                marginRight="-3px"
                marginLeft="3px"
                borderRadius="100%"
                backgroundColor={colors.orangeL}
              />
            </SmallTab>
          )}
          <SmallTab index={assetTabs.operations} data-testid="account-card-operations-tab">
            Operations
          </SmallTab>
          <SmallTab index={assetTabs.nfts} data-testid="account-card-nfts-tab">
            NFTs
          </SmallTab>
          <SmallTab index={assetTabs.tokens} data-testid="account-card-tokens-tab">
            Tokens
          </SmallTab>
          <SmallTab index={assetTabs.earn} data-testid="account-card-earn-tab">
            Earn
          </SmallTab>
        </Flex>

        <ExternalLink href={`${network.tzktExplorerUrl}/${account.address.pkh}`}>
          <Button padding="0" variant="CTAWithIcon">
            <Text marginRight="7px" size="sm">
              View in TzKT
            </Text>
            <ExternalLinkIcon stroke="inherit" />
          </Button>
        </ExternalLink>
      </TabList>
      <TabPanels height="100%">
        {showPendingTab && (
          <TabPanel
            overflowX="hidden"
            height="100%"
            paddingTop="24px"
            paddingBottom="60px"
            data-testid="account-card-pending-tab-panel"
            index={assetTabs.pending}
            paddingX="0"
          >
            {hasPendingMultisigOperations && <MultisigPendingOperations account={account} />}
            {hasPendingUnstakeRequests && (
              <PendingUnstakeRequests account={account as ImplicitAccount} />
            )}
          </TabPanel>
        )}

        <TabPanel
          overflowX="hidden"
          height="100%"
          paddingTop="24px"
          paddingBottom="60px"
          data-testid="account-card-operations-tab-panel"
          index={assetTabs.operations}
          paddingX="0"
        >
          <OperationTileContext value={{ mode: "drawer", selectedAddress: account.address }}>
            <Center display={isLoading ? "flex" : "none"} height="50px">
              <Image width="150px" height="75px" src="./static/media/loading-wheel.gif" />
            </Center>

            {!isLoading && (
              <OperationListDisplay operations={operations} owner={account.address.pkh} />
            )}
          </OperationTileContext>
        </TabPanel>

        <TabPanel
          overflowX="hidden"
          height="100%"
          paddingTop="24px"
          paddingBottom={0}
          data-testid="account-card-nfts-tab-panel"
          index={assetTabs.nfts}
          paddingX="0"
        >
          <NFTsGrid columns={3} nfts={nfts} owner={account.address.pkh} />
        </TabPanel>

        <TabPanel
          overflowX="hidden"
          height="100%"
          paddingTop="24px"
          data-testid="account-card-tokens-tab-panel"
          index={assetTabs.tokens}
          paddingX="0"
        >
          <TokenList owner={account.address.pkh} tokens={tokens} />
        </TabPanel>

        <TabPanel
          overflowX="hidden"
          paddingTop="24px"
          data-testid="account-card-earn-tab-panel"
          index={assetTabs.earn}
          paddingX="0"
        >
          <EarnTab account={account} />
        </TabPanel>
      </TabPanels>
    </Tabs>
  );
};

import { Box, Flex } from "@maroni/components/ui";

import { AccountListHeader } from "./AccountListHeader";
import { AccountListWithDrawer } from "./AccountListWithDrawer";
import { TopBar } from "../../components/TopBar";
import { TzelVaultGate } from "../../components/TzelVault/TzelVaultGate";

export const HomeView = () => (
  <Flex flexDirection="column" height="100%">
    <TopBar title="Accounts" />
    <Flex flex={1} minHeight={1}>
      <Flex flexDirection="column" flex={1} marginRight="12px" paddingBottom="12px">
        <AccountListHeader />
        <Box flex={1} overflow="hidden" borderRadius="8px">
          <AccountListWithDrawer />
        </Box>
        <TzelVaultGate />
      </Flex>
    </Flex>
  </Flex>
);

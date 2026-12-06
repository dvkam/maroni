import { Box, Button, Text } from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { type Account, getAccountGroupLabel } from "@maroni/core";
import { useAllAccounts } from "@maroni/state";

import { AccountGroup } from "./AccountGroup";
import { KeyIcon } from "../../assets/icons";
import { NestedScroll } from "../../components/NestedScroll";
import { NameMultisigFormPage } from "../../components/SendFlow/MultisigAccount/NameMultisigFormPage";
import colors from "../../style/colors";

export const AccountsList = () => {
  const accounts = useAllAccounts();
  const accountsByKind = accounts.reduce<Record<string, Account[]>>((acc, account) => {
    const key = getAccountGroupLabel(account);
    (acc[key] ??= []).push(account);
    return acc;
  }, {});
  const { openWith } = useDynamicModalContext();

  const accountTiles = Object.entries(accountsByKind).map(([accountGroupLabel, accountsByType]) => (
    <AccountGroup
      key={accountGroupLabel}
      accounts={accountsByType}
      groupLabel={accountGroupLabel}
    />
  ));

  return (
    <>
      <Box height="100%" marginRight={0}>
        <NestedScroll>
          {accountTiles.filter(Boolean)}
          <Button
            width="100%"
            height="90px"
            background={colors.black}
            border="1px dashed"
            borderColor={colors.gray[500]}
            onClick={() => openWith(<NameMultisigFormPage />)}
            variant="outline"
          >
            <Text
              display="block"
              width="100%"
              margin="20px"
              color={colors.gray[400]}
              textAlign="center"
            >
              <KeyIcon marginRight="4px" />
              Create New Multisig
            </Text>
          </Button>
        </NestedScroll>
      </Box>
    </>
  );
};

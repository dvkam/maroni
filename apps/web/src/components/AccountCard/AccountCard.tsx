import { Card, IconButton } from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { useCurrentAccount } from "@maroni/state";

import { AccountBalance } from "./AccountBalance";
import { AccountBalanceDetails } from "./AccountBalanceDetails";
import { AccountButtons } from "./AccountButtons"; // Import AccountButtons component
import { SelectorIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { AccountSelectorModal } from "../AccountSelectorModal";
import { AccountTile } from "../AccountTile";
import { CopyAddressButton } from "../CopyAddressButton";

export const AccountCard = () => {
  const color = useColor();
  const currentAccount = useCurrentAccount()!;
  const { openWith } = useDynamicModalContext();

  return (
    <Card
      gap={{
        base: "16px",
        md: "20px",
      }}
      width="100%"
      maxWidth="100%"
      minWidth={0}
      padding="8px 8px 20px 8px"
      borderRadius="40px"
    >
      <AccountTile
        background={color("100")}
        account={currentAccount}
        id="account-tile"
        details=<CopyAddressButton address={currentAccount.address.pkh} />
        onClick={() =>
          openWith(<AccountSelectorModal />, { canBeOverridden: true, closeOnOverlayClick: true })
        }
      >
        <IconButton
          alignSelf="center"
          width="fit-content"
          marginLeft="auto"
          aria-label="Account Selector"
          icon=<SelectorIcon color={color("400")} />
          size="xs"
          variant="empty"
        />
      </AccountTile>
      <AccountBalance />
      <AccountBalanceDetails />
      <AccountButtons />
    </Card>
  );
};

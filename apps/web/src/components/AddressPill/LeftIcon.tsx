import { Center, Icon, type IconProps } from "@maroni/components/ui";
import { type AddressKind } from "@maroni/components";
import { useGetOwnedAccountSafe } from "@maroni/state";
import { memo } from "react";

import { ContactIcon, DelegateIcon, FA12Icon, FA2Icon, KeyIcon } from "../../assets/icons";
import { light } from "../../styles/colors";
import { getAccountDescription } from "../AccountTile";
import { AccountTileIcon } from "../AccountTile/AccountTileIcon";

export const LeftIcon = memo(
  ({ addressKind: { type, pkh }, ...props }: { addressKind: AddressKind } & IconProps) => {
    const getOwnedAccount = useGetOwnedAccountSafe();

    switch (type) {
      case "multisig":
        return <Icon as={KeyIcon} data-testid={`${type}-icon`} {...props} />;
      case "fa1.2":
        return (
          <Icon as={FA12Icon} width="32px" height="18px" data-testid={`${type}-icon`} {...props} />
        );
      case "fa2":
        return (
          <Icon as={FA2Icon} width="25px" height="18px" data-testid={`${type}-icon`} {...props} />
        );
      case "baker":
        return <Icon as={DelegateIcon} data-testid={`${type}-icon`} {...props} />;
      case "contact":
        return <Icon as={ContactIcon} data-testid={`${type}-icon`} {...props} />;
      case "ledger":
      case "mnemonic":
      case "secret_key":
      case "social": {
        const account = getOwnedAccount(pkh);
        if (!account || account.type === "multisig") {
          return null;
        }
        // The pill shows only the name, so the avatar names the sign-in.
        return (
          <Center
            as="span"
            position="relative"
            flexShrink={0}
            width="20px"
            height="20px"
            background={light.grey.white}
            borderRadius="full"
            data-testid={`${type}-icon`}
          >
            <AccountTileIcon account={account} label={getAccountDescription(account)} size={15} />
          </Center>
        );
      }
      case "unknown":
        return null;
    }
  }
);

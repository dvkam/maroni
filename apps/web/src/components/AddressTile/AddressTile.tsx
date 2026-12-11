import { Flex, type FlexProps, Heading, Text } from "@maroni/components/ui";
import { useAddressKind } from "@maroni/components";
import { useGetAccountBalance, useGetOwnedAccountSafe } from "@maroni/state";
import { type Address, prettyTezAmount } from "@maroni/tezos";

import { AddressTileIcon } from "./AddressTileIcon";
import { useColor } from "../../styles/useColor";
import { AccountDescription, AccountTileWrapper } from "../AccountTile";
import { CopyAddressButton } from "../CopyAddressButton";

/**
 * Tile component for displaying account (owned / unknown) / contact / baker.
 *
 * Contains icon, label (optional), address and balance (optional).
 * Displays tooltip with the full label when hovered (if label is present).
 *
 * @param address - Account address.
 * @param flexProps - Defines component style.
 * @param hideBalance - If true, balance will not be displayed.
 */
export const AddressTile = ({
  size = "sm",
  address,
  hideBalance = false,
  ...flexProps
}: { address: Address; size?: "xs" | "sm"; hideBalance?: boolean | undefined } & FlexProps) => {
  const addressKind = useAddressKind(address);
  const ownAccount = useGetOwnedAccountSafe()(address.pkh);
  const color = useColor();

  const balance = useGetAccountBalance()(address.pkh);
  const isSmall = size === "xs";

  return (
    <Flex
      alignItems="center"
      justifyContent="space-between"
      width="100%"
      padding="12px 16px 12px 16px"
      background={color("100")}
      borderRadius="4px"
      data-testid="address-tile"
      {...flexProps}
    >
      <Flex alignItems="center" gap="16px" width="full">
        <AccountTileWrapper size={size}>
          <AddressTileIcon addressKind={addressKind} size={size} />
        </AccountTileWrapper>

        <Flex alignItems="flex-start" flexDirection="column" width="100%" minWidth="0">
          {addressKind.label && (
            <Flex
              alignItems="center"
              overflow="hidden"
              width="100%"
              marginRight="10px"
              whiteSpace="nowrap"
            >
              <Heading
                overflow="hidden"
                textOverflow="ellipsis"
                size={isSmall ? "sm" : "md"}
                title={addressKind.label}
              >
                {addressKind.label}
              </Heading>
            </Flex>
          )}
          {ownAccount && ownAccount.type !== "multisig" && (
            <AccountDescription maxWidth="100%" account={ownAccount} />
          )}

          <Flex alignItems="center" justifyContent="space-between" flexDirection="row" width="100%">
            <CopyAddressButton
              color={color("700")}
              fontSize={isSmall ? "12px" : "14px"}
              address={address.pkh}
              isCopyDisabled={isSmall}
              isLong={addressKind.type === "unknown"}
              variant={isSmall ? "unstyled" : "ghost"}
            />
            {!hideBalance && (
              <Text size="sm">{balance !== undefined && prettyTezAmount(balance)}</Text>
            )}
          </Flex>
        </Flex>
      </Flex>
    </Flex>
  );
};

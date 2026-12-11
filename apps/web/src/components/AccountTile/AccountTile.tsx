import { Flex, type FlexProps, Heading, Text } from "@maroni/components/ui";
import { type ImplicitAccount } from "@maroni/core";
import { getAddressSchemeBadge, truncate } from "@maroni/tezos";
import { type PropsWithChildren, type ReactNode } from "react";

import { AccountTileIcon } from "./AccountTileIcon";
import { AccountTileWrapper } from "./AccountTileWrapper";
import { useColor } from "../../styles/useColor";
import { CopyAddressButton } from "../CopyAddressButton";

export const AccountTile = ({
  account,
  children,
  size = "sm",
  nameAdornment,
  ...props
}: PropsWithChildren<{
  account: ImplicitAccount;
  size?: "xs" | "sm";
  /** Shown right after the account name, e.g. a status icon. */
  nameAdornment?: ReactNode;
}> &
  FlexProps) => {
  const color = useColor();
  const address = account.address.pkh;
  const schemeBadge = getAddressSchemeBadge(address);

  const sizes = {
    xs: 20,
    sm: 30,
  };

  const isSmall = size === "xs";
  const copyButtonStyles = isSmall
    ? {
        padding: 0,
        left: 0,
      }
    : {};

  return (
    <Flex
      gap={isSmall ? "6px" : "10px"}
      maxWidth="100%"
      minWidth={0}
      padding={isSmall ? "6px 12px 6px 6px" : "12px 0 12px 16px"}
      borderRadius="full"
      _hover={{ background: color("100") }}
      {...(props.onClick ? { cursor: "pointer" } : {})}
      data-testid="account-tile"
      data-maroni-control={props.onClick ? `Account: ${account.label} (${address})` : undefined}
      {...props}
    >
      <AccountTileWrapper size={size}>
        <AccountTileIcon account={account} size={sizes[size]} />
      </AccountTileWrapper>

      <Flex
        justifyContent="space-between"
        gap={isSmall ? "6px" : "unset"}
        width="100%"
        minWidth={0}
        marginRight={isSmall ? 0 : "20px"}
      >
        <Flex justifyContent="center" flexDirection="column" gap="2px" minWidth={0}>
          {!isSmall && (
            <Flex alignItems="center" flexWrap="wrap" gap="6px">
              <Heading color={color("900")} size="sm">
                {account.type === "social" ? truncate(account.label, 28) : account.label}
              </Heading>
              {nameAdornment}
              {schemeBadge && (
                <Text
                  as="span"
                  padding="2px 7px"
                  color={schemeBadge.kind === "post_quantum" ? "#9A5B13" : color("700")}
                  fontSize="11px"
                  fontWeight="600"
                  lineHeight="1.2"
                  background={
                    schemeBadge.kind === "post_quantum" ? "rgba(217, 119, 6, 0.14)" : color("100")
                  }
                  borderRadius="full"
                  data-testid="address-scheme-badge"
                >
                  {schemeBadge.label}
                </Text>
              )}
            </Flex>
          )}
          <CopyAddressButton address={address} isCopyDisabled={isSmall} {...copyButtonStyles} />
        </Flex>

        {children}
      </Flex>
    </Flex>
  );
};

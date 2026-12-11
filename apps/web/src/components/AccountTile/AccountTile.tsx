import { Flex, type FlexProps, Heading, Text } from "@maroni/components/ui";
import { type ImplicitAccount } from "@maroni/core";
import { getAddressSchemeBadge } from "@maroni/tezos";
import { type PropsWithChildren, type ReactNode } from "react";

import { AccountDescription, getAccountDescription } from "./AccountDescription";
import styles from "./AccountTile.module.css";
import { AccountTileIcon } from "./AccountTileIcon";
import { AccountTileWrapper } from "./AccountTileWrapper";
import { useColor } from "../../styles/useColor";
import { CopyAddressButton } from "../CopyAddressButton";

/**
 * An account's avatar, name and the sign-in it belongs to, with `children` on the right. The small
 * size shows the avatar and address only.
 */
export const AccountTile = ({
  account,
  children,
  size = "sm",
  nameAdornment,
  details,
  className,
  ...props
}: PropsWithChildren<{
  account: ImplicitAccount;
  size?: "xs" | "sm";
  /** Shown right after the account name, e.g. a status icon. Never wraps below the name. */
  nameAdornment?: ReactNode;
  /** A further line under the sign-in line, e.g. the address. */
  details?: ReactNode;
}> &
  FlexProps) => {
  const color = useColor();
  const address = account.address.pkh;
  const schemeBadge = getAddressSchemeBadge(address);
  const isSmall = size === "xs";

  const sizes = {
    xs: 20,
    sm: 30,
  };

  return (
    <Flex
      alignItems="center"
      gap={isSmall ? "6px" : "10px"}
      maxWidth="100%"
      minWidth={0}
      padding={isSmall ? "6px 12px 6px 6px" : "10px 8px 10px 16px"}
      borderRadius="full"
      className={[props.onClick ? styles["row"] : undefined, className].filter(Boolean).join(" ")}
      {...(props.onClick ? { cursor: "pointer" } : {})}
      data-testid="account-tile"
      data-maroni-control={props.onClick ? `Account: ${account.label} (${address})` : undefined}
      {...props}
    >
      <AccountTileWrapper size={size}>
        <AccountTileIcon
          account={account}
          // The small tile shows no name or sign-in, so the avatar says them.
          label={isSmall ? `${account.label}, ${getAccountDescription(account)}` : undefined}
          size={sizes[size]}
        />
      </AccountTileWrapper>

      {isSmall ? (
        <Flex justifyContent="space-between" gap="6px" width="100%" minWidth={0}>
          <CopyAddressButton left={0} padding={0} address={address} isCopyDisabled />
          {children}
        </Flex>
      ) : (
        <Flex alignItems="center" flex="1" gap="12px" minWidth={0}>
          <Flex justifyContent="center" flexDirection="column" flex="1" gap="2px" minWidth={0}>
            <Flex alignItems="center" gap="6px" minWidth={0}>
              <Heading
                overflow="hidden"
                minWidth={0}
                color={color("900")}
                whiteSpace="nowrap"
                textOverflow="ellipsis"
                data-testid="account-name"
                size="sm"
                title={account.label}
              >
                {account.label}
              </Heading>
              {nameAdornment && (
                <Flex flexShrink={0} data-testid="account-name-adornment">
                  {nameAdornment}
                </Flex>
              )}
              {schemeBadge && (
                <Text
                  as="span"
                  flexShrink={0}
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
            <AccountDescription account={account} />
            {details}
          </Flex>
          {children}
        </Flex>
      )}
    </Flex>
  );
};

import { Box, Divider, Flex, type FlexProps, Text, useMediaQuery } from "@maroni/components/ui";
import { Link, useLocation } from "@tanstack/react-router";
import { usePrefetchOperations } from "@maroni/data-polling";
import {
  operationsText,
  summarizeBatchCart,
  useAllAccounts,
  useBatches,
  useSpendableBalanceOfAllAccounts,
} from "@maroni/state";
import { type ReactElement, useCallback, useId } from "react";

import { AppVersion } from "./AppVersion";
import { CollapseMenuButton, useCollapseMenu } from "./CollapseMenuButton";
import plainButton from "./CollapseMenuButton/CollapseMenuButton.module.css";
import { MaroniLogo } from "./MaroniLogo";
import { NetworkSelector } from "./NetworkSelector";
import { TezRecapDisplay } from "./TezRecapDisplay";
import { UpdateAppButton } from "./UpdateAppButton";
import {
  AccountsIcon,
  AddressBookIcon,
  BatchIcon,
  CoinIcon,
  DiamondIcon,
  GearIcon,
  HelpIcon,
  LockIcon,
  RefreshClockIcon,
} from "../assets/icons";
import colors from "../style/colors";
import { useLockMaroni } from "../vault/useLockMaroni";

const LOCK_MARONI = "Lock Maroni";

export const SideNavbar = () => {
  const { isCollapsed, toggle } = useCollapseMenu();
  const menuId = useId();

  return (
    <Flex
      id={menuId}
      alignItems={isCollapsed ? "center" : "normal"}
      flexDirection="column"
      width={isCollapsed ? "80px" : "236px"}
      padding={isCollapsed ? "30px 20px" : "30px"}
      background={colors.gray[900]}
      data-testid={`side-navbar${isCollapsed ? "-collapsed" : ""}`}
    >
      <Box>
        {/* The collapse button keeps its place in the tree, so it keeps the focus as it
            collapses or expands the menu. */}
        <Flex alignItems="center" justifyContent="space-between" height="30px">
          {!isCollapsed && <MaroniLogo width="38px" height="38px" />}
          <Flex>
            {!isCollapsed && <NetworkSelector />}
            <CollapseMenuButton
              marginTop={isCollapsed ? 0 : "2px"}
              marginRight={isCollapsed ? 0 : "-14px"}
              isCollapsed={isCollapsed}
              menuId={menuId}
              toggle={toggle}
            />
          </Flex>
        </Flex>
        <Divider marginTop="28px" />
      </Box>
      <Flex justifyContent="space-between" flexDirection="column" flex={1}>
        <Box
          alignItems={isCollapsed ? "center" : "normal"}
          justifyContent={isCollapsed ? "space-around" : "normal"}
          display={isCollapsed ? "flex" : "block"}
          height="100%"
        >
          {!isCollapsed && (
            <>
              <UpdateAppButton />
              <TotalBalance />
            </>
          )}
          <Box>
            <MenuItem icon=<AccountsIcon /> isCollapsed={isCollapsed} label="Accounts" to="/home" />
            <MenuItem icon=<DiamondIcon /> isCollapsed={isCollapsed} label="NFTs" to="/nfts" />
            <MenuItem
              icon=<RefreshClockIcon width="24px" height="24px" />
              isCollapsed={isCollapsed}
              label="Operations"
              to="/operations"
            />
            <MenuItem icon=<CoinIcon /> isCollapsed={isCollapsed} label="Tokens" to="/tokens" />
            <BatchMenuItem isCollapsed={isCollapsed} />
          </Box>
        </Box>
        <Box>
          <Divider />
          <MenuItem
            marginTop="22px"
            icon=<AddressBookIcon />
            isCollapsed={isCollapsed}
            label="Address Book"
            to="/address-book"
          />
          <LockMenuItem isCollapsed={isCollapsed} />
          <MenuItem icon=<GearIcon /> isCollapsed={isCollapsed} label="Settings" to="/settings" />
          <MenuItem icon=<HelpIcon /> isCollapsed={isCollapsed} label="Help" to="/help" />
          <AppVersion
            marginTop="24px"
            fontSize="14px"
            textAlign={isCollapsed ? "center" : "left"}
            isCollapsed={isCollapsed}
          />
        </Box>
      </Flex>
    </Flex>
  );
};

type SideNavRoute =
  | "/home"
  | "/nfts"
  | "/operations"
  | "/tokens"
  | "/batch"
  | "/address-book"
  | "/settings"
  | "/help";

// The name a screen reader gives the item; a count is said with it.
const accessibleName = (label: string, count: number | undefined) => {
  if (count === undefined) {
    return label;
  }
  return `${label}, ${count === 0 ? "empty" : operationsText(count)}`;
};

// Two digits fit the badge of the collapsed menu; a longer batch still reads as large.
const badgeText = (count: number) => (count > 99 ? "99+" : String(count));

const MenuItem = ({
  icon,
  label,
  to,
  isCollapsed,
  count,
  ...flexProps
}: {
  label: string;
  icon: ReactElement;
  to: SideNavRoute;
  isCollapsed: boolean;
  /** A number shown with the label, such as the operations queued in the batch. */
  count?: number;
} & FlexProps) => {
  const currentLocation = useLocation();
  const isSelected = currentLocation.pathname.startsWith(to);
  const allAccounts = useAllAccounts();
  const prefetchOperations = usePrefetchOperations();

  const handlePrefetch = useCallback(() => {
    if (to === "/operations" && allAccounts.length > 0) {
      prefetchOperations(allAccounts);
    }
  }, [to, allAccounts, prefetchOperations]);

  return (
    <Link
      aria-label={accessibleName(label, count)}
      onFocus={handlePrefetch}
      onMouseEnter={handlePrefetch}
      to={to}
    >
      <Flex
        position="relative"
        alignItems="center"
        justifyContent="flex-start"
        width={isCollapsed ? "44px" : "176px"}
        marginBottom="8px"
        padding="10px"
        background={isSelected ? colors.gray[600] : "transparent"}
        borderRadius="4px"
        _hover={{
          background: isSelected ? colors.gray[600] : colors.gray[800],
        }}
        cursor="pointer"
        {...flexProps}
      >
        {icon}
        {!isCollapsed && (
          <Text marginLeft="10px" size="sm">
            {label}
          </Text>
        )}
        {/* The count sits at the end of the item, or on the icon's top right corner when the
            menu is collapsed, so the item keeps its size and the label its place as the count
            changes. A collapsed badge starts 10px inside the icon's right edge, with its middle on
            the icon's top edge, and grows to the right, away from the icon, as the count gets
            longer. The link's name already says the count. */}
        {count !== undefined && count > 0 && (
          <Text
            as="span"
            position={isCollapsed ? "absolute" : "static"}
            top="1px"
            left="24px"
            minWidth={isCollapsed ? "18px" : "3ch"}
            marginLeft="auto"
            paddingX={isCollapsed ? "4px" : "0"}
            color={isCollapsed ? colors.white : colors.gray[400]}
            lineHeight="18px"
            textAlign={isCollapsed ? "center" : "right"}
            background={isCollapsed ? colors.gray[500] : "transparent"}
            borderRadius="9px"
            aria-hidden="true"
            data-testid="batch-count"
            size={isCollapsed ? "xs" : "sm"}
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {isCollapsed ? badgeText(count) : count}
          </Text>
        )}
      </Flex>
    </Link>
  );
};

/**
 * Lock Maroni: a button with the look of the links around it. It locks the wallet at once, and
 * stays disabled until the page reloads to the lock screen. Collapsed, it shows only its icon and
 * keeps its name.
 */
const LockMenuItem = ({ isCollapsed }: { isCollapsed: boolean }) => {
  const { isLocking, lock } = useLockMaroni();
  return (
    <Flex
      as="button"
      // The plain look of the side menu's other button, the collapse button.
      className={plainButton["button"]}
      alignItems="center"
      justifyContent="flex-start"
      width={isCollapsed ? "44px" : "176px"}
      marginBottom="8px"
      padding="10px"
      borderRadius="4px"
      _hover={isLocking ? {} : { background: colors.gray[800] }}
      cursor={isLocking ? "default" : "pointer"}
      aria-label={LOCK_MARONI}
      data-testid="lock-maroni"
      disabled={isLocking}
      onClick={lock}
      type="button"
    >
      <LockIcon />
      {!isCollapsed && (
        <Text marginLeft="10px" size="sm">
          {LOCK_MARONI}
        </Text>
      )}
    </Flex>
  );
};

/** The batch item says how many operations are queued on the selected network. */
const BatchMenuItem = ({ isCollapsed }: { isCollapsed: boolean }) => {
  const { operationCount } = summarizeBatchCart(useBatches());
  return (
    <MenuItem
      count={operationCount}
      icon=<BatchIcon />
      isCollapsed={isCollapsed}
      label="Batch"
      to="/batch"
    />
  );
};

const TotalBalance = () => {
  const balance = useSpendableBalanceOfAllAccounts();
  const [isShort] = useMediaQuery("(max-height: 900px)");

  return (
    <Box marginTop="24px" marginBottom={isShort ? "30px" : "100px"} data-testid="total-balance">
      <Text marginBottom="4px" size="sm">
        Balance
      </Text>
      {balance && <TezRecapDisplay balance={balance.mutez} dollarBalance={balance.usd} />}
    </Box>
  );
};

import { Box, Center, type FlexProps, Text } from "@maroni/components/ui";
import { Link } from "@tanstack/react-router";
import { type RawPkh } from "@maroni/tezos";

import { RefreshClockIcon } from "../../../assets/icons";
import colors from "../../../style/colors";

export type ViewAllRoute = "/nfts" | "/operations" | "/tokens";

/**
 * Simple link to view all account's assets for one of categories.
 *
 * @param to - route to navigate to (/nfts, /tokens, etc.).
 * @param owner - address of the account for which the drawer was opened.
 */
export const ViewAllLink = ({
  to,
  owner,
  ...props
}: { to: ViewAllRoute; owner: RawPkh } & FlexProps) => (
  <Center {...props}>
    <Box
      color={colors.gray[300]}
      stroke={colors.gray[450]}
      _hover={{ color: colors.green, stroke: colors.green, textDecoration: "underline" }}
    >
      <Link search={{ accounts: [owner] }} to={to}>
        <RefreshClockIcon display="inline" stroke="inherit" />
        <Text display="inline" size="sm">
          &nbsp;View All
        </Text>
      </Link>
    </Box>
  </Center>
);

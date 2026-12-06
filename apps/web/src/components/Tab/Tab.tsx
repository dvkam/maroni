import { Tab as ChakraTab } from "@chakra-ui/react";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { usePrefetchOperations } from "@umami/data-polling";
import { useCurrentAccount } from "@umami/state";
import { useCallback } from "react";

import { preloadWebRoute } from "../../routePreloaders";
import { useColor } from "../../styles/useColor";

export type TabRoute = "/tokens" | "/nfts" | "/earn" | "/activity";

type TabProps = {
  to: TabRoute;
  label: string;
};

export const Tab = ({ to, label }: TabProps) => {
  const matchRoute = useMatchRoute();
  const isActive = Boolean(matchRoute({ to }));
  const color = useColor();
  const currentAccount = useCurrentAccount();
  const prefetchOperations = usePrefetchOperations();

  const handlePrefetch = useCallback(() => {
    preloadWebRoute(to);
    if (to === "/activity" && currentAccount) {
      prefetchOperations([currentAccount]);
    }
  }, [to, currentAccount, prefetchOperations]);

  return (
    <ChakraTab
      as={Link}
      width="full"
      onFocus={handlePrefetch}
      onMouseEnter={handlePrefetch}
      to={to}
      {...(isActive && {
        bg: color("100"),
        color: color("900"),
      })}
    >
      {label}
    </ChakraTab>
  );
};

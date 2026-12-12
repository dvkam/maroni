import { Tab as ChakraTab } from "@maroni/components/ui";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { usePrefetchOperations } from "@maroni/data-polling";
import { useCurrentAccount } from "@maroni/state";
import { useCallback } from "react";

import { preloadWebRoute } from "../../routePreloaders";
import { useColor } from "../../styles/useColor";
import { useIsAccountVerified } from "../Onboarding/VerificationFlow";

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
  const isVerified = useIsAccountVerified();
  const prefetchOperations = usePrefetchOperations();

  const handlePrefetch = useCallback(() => {
    preloadWebRoute(to);
    if (to === "/activity" && currentAccount && isVerified) {
      prefetchOperations([currentAccount]);
    }
  }, [to, currentAccount, isVerified, prefetchOperations]);

  return (
    <ChakraTab
      as={Link}
      index={0}
      width="full"
      // The tabs share the bar's width; on a phone their side padding is small enough for the
      // four of them to fit the narrowest screen, and a wider one spreads them out anyway.
      paddingX={{ base: "8px", md: "16px" }}
      borderRadius="full"
      aria-current={isActive ? "page" : undefined}
      aria-selected={isActive}
      data-label={label}
      onFocus={handlePrefetch}
      onMouseEnter={handlePrefetch}
      textDecoration="none"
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

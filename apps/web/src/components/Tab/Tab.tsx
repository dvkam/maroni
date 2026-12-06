import { Tab as ChakraTab } from "@chakra-ui/react";
import { Link, useMatchRoute } from "@tanstack/react-router";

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

  return (
    <ChakraTab
      as={Link}
      width="full"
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

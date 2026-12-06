import { Flex, Icon, IconButton } from "@maroni/components/ui";
import { useDynamicDrawerContext } from "@maroni/components";

import { MenuIcon } from "../../assets/icons";
import { Menu } from "../Menu";
import { useOnWalletConnect } from "../WalletConnect";

export const Actions = () => {
  const { openWith } = useDynamicDrawerContext();
  const onWalletConnect = useOnWalletConnect();

  return (
    <Flex alignItems="center" gap="24px">
      <IconButton
        aria-label="Open menu"
        icon=<Icon
          as={MenuIcon}
          width={{
            base: "18px",
            md: "24px",
          }}
          height="auto"
        />
        isRound
        onClick={() => openWith(<Menu onWalletConnect={onWalletConnect} />)}
        size={{
          base: "md",
          md: "lg",
        }}
        variant="iconButtonSolid"
      />
    </Flex>
  );
};

import { Flex, Icon, IconButton } from "@maroni/components/ui";
import { useDynamicDrawerContext } from "@maroni/components";

import { MenuIcon } from "../../assets/icons";
import { BatchCartButton } from "../BatchCart/BatchCartButton";
import { Menu } from "../Menu";
import { useOnWalletConnect } from "../WalletConnect";

export const Actions = () => {
  const { openWith } = useDynamicDrawerContext();
  const onWalletConnect = useOnWalletConnect();

  return (
    // Narrower on a phone, where the account tile shares the header with these buttons.
    <Flex alignItems="center" gap={{ base: "12px", md: "24px" }}>
      <BatchCartButton />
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

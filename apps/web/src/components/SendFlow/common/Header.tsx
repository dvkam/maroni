import { AspectRatio, Flex, Heading, Image } from "@maroni/components/ui";
import { type Network } from "@maroni/tezos";

import { CodeSandboxIcon } from "../../../assets/icons";
import { useColor } from "../../../styles/useColor";
import { VerifyInfobox } from "../../WalletConnect/VerifyInfobox";
import { SignPageHeader } from "../SignPageHeader";
import { type SignHeaderProps } from "../utils";

export const Header = ({
  headerProps,
  network,
  title,
}: {
  headerProps: SignHeaderProps;
  // The network of the estimate, which the operation is sent on.
  network: Network;
  title?: string;
}) => {
  const color = useColor();

  return (
    <>
      <SignPageHeader network={network} {...(title !== undefined ? { title } : {})}>
        <Flex
          alignItems="center"
          marginTop="16px"
          padding="15px"
          borderRadius="4px"
          backgroundColor={color("100")}
        >
          <AspectRatio width="30px" marginRight="12px" ratio={1}>
            <Image
              borderRadius="4px"
              objectFit="cover"
              fallback=<CodeSandboxIcon width="36px" height="36px" />
              {...(headerProps.appIcon !== undefined ? { src: headerProps.appIcon } : {})}
            />
          </AspectRatio>
          <Heading data-testid="app-name" size="sm">
            {headerProps.appName}
          </Heading>
        </Flex>
      </SignPageHeader>
      {headerProps.requestId.sdkType === "walletconnect" ? (
        <VerifyInfobox
          isScam={headerProps.isScam ?? false}
          validationStatus={headerProps.validationStatus ?? "UNKNOWN"}
        />
      ) : null}
    </>
  );
};

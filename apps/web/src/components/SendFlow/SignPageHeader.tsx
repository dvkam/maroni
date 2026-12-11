import { Flex, Heading, ModalHeader, Text } from "@maroni/components/ui";
import { type AccountOperations, type ImplicitAccount } from "@maroni/core";
import { type Network, isDefault, networkLabel } from "@maroni/tezos";
import { type PropsWithChildren } from "react";

import { type SignPageMode } from "./utils";
import { useColor } from "../../styles/useColor";
import { ModalBackButton } from "../BackButton";
import { ModalCloseButton } from "../CloseButton";

/**
 * @deprecated - not needed in web, was copied over from desktop
 */
export const headerText = (
  _operationType: AccountOperations["type"],
  _mode: SignPageMode
): string => "Confirm transaction";

export const subTitle = (signer: ImplicitAccount): string | undefined => {
  switch (signer.type) {
    case "ledger":
    case "social":
      return;
    case "mnemonic":
    case "secret_key":
      return "Enter your password to confirm this transaction.";
  }
};

// A network of the app by its name capitalised; a network the user added by the name they gave it.
const networkName = (network: Network): string => {
  const label = networkLabel(network);
  return isDefault(network) ? label.charAt(0).toUpperCase() + label.slice(1) : label;
};

const NetworkLine = ({ network }: { network: Network }) => {
  const color = useColor();

  return (
    <Flex alignItems="center" justifyContent="center" marginTop="10px" data-testid="sign-network">
      <Heading marginRight="4px" color={color("700")} size="sm">
        Network:
      </Heading>
      <Text color={color("700")} fontWeight="400" size="sm">
        {networkName(network)}
      </Text>
    </Flex>
  );
};

// An operation is sent on the network it was estimated on, which the page names, whichever
// network is selected by then. A signed message is not sent to any network.
type SignPageNetwork =
  | { isOffChainSign?: false; network: Network }
  | { isOffChainSign: true; network?: undefined };

export const SignPageHeader = ({
  title,
  network,
  children,
}: PropsWithChildren<{ title?: string } & SignPageNetwork>) => (
  <ModalHeader>
    <ModalBackButton />
    <Heading data-testid="sign-page-header" size="xl">
      {title || "Confirm Transaction"}
    </Heading>
    <ModalCloseButton />
    {network && <NetworkLine network={network} />}
    {children}
  </ModalHeader>
);

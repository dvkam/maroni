import { Flex, Heading, ModalCloseButton, Text } from "@maroni/components/ui";
import { type AccountOperations, type ImplicitAccount } from "@maroni/core";
import { type Network, networkDisplayName } from "@maroni/tezos";
import { type PropsWithChildren } from "react";

import { HeaderWrapper } from "./FormPageHeader";
import { type SignPageMode } from "./utils";
import colors from "../../style/colors";
import { ModalBackButton } from "../ModalBackButton";

export const headerText = (
  operationType: AccountOperations["type"],
  mode: SignPageMode
): string => {
  let action;
  switch (operationType) {
    case "implicit":
      action = mode === "batch" ? "Submit" : "Confirm";
      break;
    case "proposal":
      action = "Propose";
  }
  switch (mode) {
    case "single":
      return `${action} Transaction`;
    case "batch":
      return `${action} Batch`;
  }
};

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

/**
 * The network an operation is sent on: the one it was estimated on, whichever network is
 * selected by then. Every page that confirms an operation shows it in its header.
 */
export const SignPageNetwork = ({ network }: { network: Network }) => (
  <Flex alignItems="center" justifyContent="center" marginTop="10px" data-testid="sign-network">
    <Heading marginRight="4px" color={colors.gray[450]} size="sm">
      Network:
    </Heading>
    <Text color={colors.gray[400]} size="sm">
      {networkDisplayName(network)}
    </Text>
  </Flex>
);

// TODO: pass in AccountOperations instead of signer & operationsType
export const SignPageHeader = ({
  goBack,
  mode,
  network,
  operationsType,
  signer,
  title,
  description,
  children,
}: PropsWithChildren<{
  goBack?: () => void;
  mode: SignPageMode;
  // The network of the estimate, which the operation is sent on.
  network: Network;
  operationsType: AccountOperations["type"];
  signer: ImplicitAccount;
  title?: string;
  description?: string;
}>) => (
  <HeaderWrapper>
    {goBack && <ModalBackButton onClick={goBack} />}
    <Heading data-testid="sign-page-header" size="2xl">
      {title || headerText(operationsType, mode)}
    </Heading>
    <Text marginTop="10px" color={colors.gray[400]} textAlign="center" size="sm">
      {description || subTitle(signer)}
    </Text>
    <ModalCloseButton />
    <SignPageNetwork network={network} />
    {children}
  </HeaderWrapper>
);

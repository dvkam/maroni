import {
  Box,
  Button,
  Card,
  Divider,
  HStack,
  Icon,
  ModalBody,
  ModalContent,
  ModalFooter,
  Text,
  VStack,
} from "@maroni/components/ui";
import { type NetworkType } from "@ecadlabs/beacon-wallet";
import { type WalletKitTypes } from "@reown/walletkit";
import { useAppForm, useDynamicModalContext, useFormSelector } from "@maroni/components";
import {
  WALLET_CONNECT_METHODS,
  WcScenarioType,
  connectScopesText,
  useAsyncActionHandler,
  useGetImplicitAccount,
  useToggleWcPeerListUpdated,
  useValidateWcRequest,
  walletConnectRequestedScopes,
  walletConnectUnsupportedMethodsText,
  walletKit,
} from "@maroni/state";
import { WalletConnectError, WcErrorCode } from "@maroni/utils";
import { type SessionTypes, type Verify } from "@walletconnect/types";
import { buildApprovedNamespaces, getSdkError } from "@walletconnect/utils";

import { AlertTriangleIcon, CheckmarkIcon, CloseIcon } from "../../assets/icons";
import { OwnedImplicitAccountsAutocomplete } from "../AddressAutocomplete";
import { FormFieldControl } from "../form/FormFieldControl";
import { ProjectInfoCard } from "./ProjectInfoCard";
import { VerifyInfobox } from "./VerifyInfobox";
import { useColor } from "../../styles/useColor";

export const SessionProposalModal = ({
  proposal,
  network,
}: {
  proposal: WalletKitTypes.SessionProposal;
  network: NetworkType;
}) => {
  const getAccount = useGetImplicitAccount();
  const toggleWcPeerListUpdated = useToggleWcPeerListUpdated();
  const validateWcRequest = useValidateWcRequest();
  const color = useColor();

  const { goBack } = useDynamicModalContext();
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();

  const verifyContext: Verify.Context = proposal.verifyContext;
  const isScam = verifyContext.verified.isScam;
  const validationStatus = verifyContext.verified.validation;
  const requested = walletConnectRequestedScopes(proposal.params);
  const unsupportedText = walletConnectUnsupportedMethodsText(requested);

  const form = useAppForm({
    defaultValues: { address: "" },
  });
  const isValid = useFormSelector(form.store, state => state.canSubmit && state.isValid);

  const onApprove = () =>
    handleAsyncAction(async () => {
      const account = getAccount(form.getFieldValue("address"));
      validateWcRequest("session proposal", proposal.id, WcScenarioType.APPROVE, goBack);
      // prepare the list of accounts and networks to approve
      const namespaces = buildApprovedNamespaces({
        proposal: proposal.params,
        supportedNamespaces: {
          tezos: {
            chains: [network],
            methods: [...WALLET_CONNECT_METHODS],
            events: [],
            accounts: [`${network}:${account.address.pkh}`],
          },
        },
      });

      goBack();
      try {
        const session: SessionTypes.Struct = await walletKit.approveSession({
          id: proposal.id,
          namespaces,
          sessionProperties: {},
        });
        console.log("WC session approved", session);
        toggleWcPeerListUpdated();
      } catch (error: unknown) {
        throw new WalletConnectError(
          "Failed to approve the session. Check the connection at dApp side and try again.",
          WcErrorCode.SESSION_NOT_FOUND,
          null,
          error instanceof Error ? error.message : undefined
        );
      }
    });

  const onReject = () =>
    handleAsyncAction(async () => {
      // Close immediately assuming that the user wants to get rid of the modal
      goBack();

      console.log("WC session rejected");
      if (validateWcRequest("session proposal", proposal.id, WcScenarioType.REJECT, goBack)) {
        await walletKit.rejectSession({
          id: proposal.id,
          reason: getSdkError("USER_REJECTED_METHODS"),
        });
      }
    });

  return (
    <form.AppForm>
      <ModalContent>
        <ModalBody>
          <Card>
            <ProjectInfoCard metadata={proposal.params.proposer.metadata} />
            <VStack margin="auto" spacing="16px">
              <HStack
                margin="auto"
                padding="8px"
                border="1px solid"
                borderColor="warning"
                borderRadius="md"
              >
                <Icon as={AlertTriangleIcon} color="warning" verticalAlign="bottom" />
                <Card marginLeft="8px">Beta version. Use with caution.</Card>
              </HStack>
            </VStack>
            <VerifyInfobox
              {...(isScam !== undefined ? { isScam } : {})}
              validationStatus={validationStatus}
            />
            <Divider />
            <Box marginBottom="16px" fontSize="xl" fontWeight="semibold">
              Requested permissions
            </Box>

            <VStack align="start" spacing="8px">
              <HStack>
                <Icon as={CheckmarkIcon} />
                <Card marginLeft="8px">View your balance and activity</Card>
              </HStack>
              <HStack>
                <Icon as={CheckmarkIcon} />
                <Card marginLeft="8px">Send approval requests</Card>
              </HStack>
              <HStack color={color("500")}>
                <Icon as={CloseIcon} />
                <Card marginLeft="8px">Move funds without permission</Card>
              </HStack>
            </VStack>

            <Box marginTop="8px">
              <FormFieldControl marginTop="24px" name="address">
                <OwnedImplicitAccountsAutocomplete
                  allowUnknown={false}
                  inputName="address"
                  label="Select Account"
                />
              </FormFieldControl>
              <Text marginTop="16px" color={color("500")}>
                Network:
              </Text>
              <Text marginLeft="8px">{network}</Text>
              <Text marginTop="16px" data-testid="requested-scopes">
                {connectScopesText(proposal.params.proposer.metadata.name, requested.scopes)}
              </Text>
              {unsupportedText && (
                <Text marginTop="8px" color={color("500")} data-testid="unsupported-scopes">
                  {unsupportedText}
                </Text>
              )}
            </Box>
            <Divider />
          </Card>
        </ModalBody>
        {/* Approving is the one primary action; refusing is the neutral solid button beside it. */}
        <ModalFooter gap="12px">
          <Button width="100%" isDisabled={isLoading} onClick={onReject} size="lg" variant="solid">
            Reject
          </Button>
          <Button
            width="100%"
            isDisabled={!isValid || Boolean(isScam)}
            isLoading={isLoading}
            loadingText="Approving..."
            onClick={onApprove}
            size="lg"
            variant="primary"
          >
            Approve
          </Button>
        </ModalFooter>
      </ModalContent>
    </form.AppForm>
  );
};

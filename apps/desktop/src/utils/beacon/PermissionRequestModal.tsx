import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  AspectRatio,
  Button,
  Flex,
  Heading,
  Image,
  Link,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import {
  BeaconMessageType,
  type BeaconResponseInputMessage,
  type PermissionRequestOutput,
} from "@ecadlabs/beacon-wallet";
import { FormFieldError, useAppForm, useDynamicModalContext } from "@maroni/components";
import {
  WalletClient,
  beaconRequestedScopes,
  beaconUnsupportedScopesText,
  connectScopesText,
  useAddBeaconConnection,
  useAsyncActionHandler,
  useGetImplicitAccount,
} from "@maroni/state";

import { JsValueWrap } from "../../components/AccountDrawer/JsValueWrap";
import { OwnedImplicitAccountsAutocomplete } from "../../components/AddressAutocomplete";
import { FormFieldControl, validateAddress } from "../../components/FormFields";
import colors from "../../style/colors";

export const PermissionRequestModal = ({ request }: { request: PermissionRequestOutput }) => {
  const addConnectionToBeaconSlice = useAddBeaconConnection();
  const getAccount = useGetImplicitAccount();
  const { goBack } = useDynamicModalContext();
  const { handleAsyncAction } = useAsyncActionHandler();
  const form = useAppForm({
    defaultValues: { address: "" },
  });
  const { scopes, unsupported } = beaconRequestedScopes(request.scopes);
  const unsupportedText = beaconUnsupportedScopesText(unsupported);

  const grant = () =>
    handleAsyncAction(async () => {
      const account = getAccount(form.getFieldValue("address"));
      const approvedScopes = [...request.scopes];
      const response: BeaconResponseInputMessage = {
        type: BeaconMessageType.PermissionResponse,
        network: request.network,
        scopes: approvedScopes,
        id: request.id,
        publicKey: account.pk,
        // TODO: update when we start supporting abstracted accounts
        walletType: "implicit",
      };

      await WalletClient.respond(response);

      addConnectionToBeaconSlice(
        request.senderId,
        account.address.pkh,
        request.network.type,
        approvedScopes
      );
    }).finally(goBack);

  return (
    <form.AppForm>
      <ModalContent>
        <ModalHeader marginBottom="24px">
          <Flex alignItems="center" justifyContent="center">
            Permission Request
          </Flex>
          <Text marginTop="10px" color={colors.gray[400]} textAlign="center" size="sm">
            {request.appMetadata.name} is requesting permission to sign this operation.
          </Text>
        </ModalHeader>
        <ModalCloseButton />
        <ModalBody data-testid="beacon-request-body">
          <Flex
            alignItems="center"
            marginTop="16px"
            padding="15px"
            borderRadius="4px"
            backgroundColor={colors.gray[800]}
          >
            <AspectRatio width="60px" marginRight="12px" ratio={1}>
              <Image
                borderRadius="4px"
                {...(request.appMetadata.icon !== undefined
                  ? { src: request.appMetadata.icon }
                  : {})}
              />
            </AspectRatio>
            <Heading size="sm">{request.appMetadata.name}</Heading>
          </Flex>

          <Flex alignItems="center" justifyContent="space-between" marginTop="12px">
            <Flex alignItems="center" gap="4px">
              <Text size="xs">Suspicious DApp? </Text>
              <Link
                fontSize="12px"
                textDecoration="underline"
                href="mailto:support@maroni.wtf"
                isExternal
              >
                Report
              </Link>
            </Flex>
            <Flex alignItems="center" justifyContent="center">
              <Heading marginRight="4px" color={colors.gray[450]} size="md">
                Network:
              </Heading>
              <Text color={colors.gray[400]}>
                {request.network.type.charAt(0).toUpperCase() +
                  request.network.type.slice(1).toLowerCase()}
              </Text>
            </Flex>
          </Flex>

          <Text marginTop="16px" color={colors.gray[400]} data-testid="requested-scopes" size="sm">
            {connectScopesText(request.appMetadata.name, scopes)}
          </Text>
          {unsupportedText && (
            <Text
              marginTop="8px"
              color={colors.gray[400]}
              data-testid="unsupported-scopes"
              size="sm"
            >
              {unsupportedText}
            </Text>
          )}

          <Accordion marginTop="16px" allowToggle={true}>
            <AccordionItem background={colors.gray[800]} border="none" borderRadius="8px">
              <AccordionButton>
                <Heading flex="1" textAlign="left" marginY="10px" size="md">
                  Request
                </Heading>
                <AccordionIcon />
              </AccordionButton>
              <AccordionPanel>
                <JsValueWrap overflow="auto" maxHeight="250px" value={request} />
              </AccordionPanel>
            </AccordionItem>
          </Accordion>

          <form.AppField
            name="address"
            validators={{
              onMount: ({ value }) => validateAddress(value),
              onChange: ({ value }) => validateAddress(value),
            }}
          >
            {() => (
              <FormFieldControl marginTop="24px">
                <OwnedImplicitAccountsAutocomplete allowUnknown={false} label="Select Account" />
                <FormFieldError />
              </FormFieldControl>
            )}
          </form.AppField>
        </ModalBody>
        <ModalFooter>
          <form.Subscribe selector={state => state.canSubmit}>
            {canSubmit => (
              <Button width="100%" isDisabled={!canSubmit} onClick={grant} size="lg">
                Allow
              </Button>
            )}
          </form.Subscribe>
        </ModalFooter>
      </ModalContent>
    </form.AppForm>
  );
};

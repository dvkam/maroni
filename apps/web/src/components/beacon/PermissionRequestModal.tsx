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
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import {
  type BeaconResponseInputMessage,
  type PermissionRequestOutput,
} from "@ecadlabs/beacon-wallet";
import { useAppForm, useDynamicModalContext, useFormSelector } from "@maroni/components";
import {
  WalletClient,
  beaconRequestedScopes,
  beaconUnsupportedScopesText,
  connectScopesText,
  useAddBeaconConnection,
  useAsyncActionHandler,
  useGetImplicitAccount,
} from "@maroni/state";
import { BeaconMessageType } from "@maroni/utils";

import { CodeSandboxIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { OwnedImplicitAccountsAutocomplete } from "../AddressAutocomplete";
import { ModalCloseButton } from "../CloseButton";
import { FormFieldControl } from "../form/FormFieldControl";
import { JsValueWrap } from "../JsValueWrap";

export const PermissionRequestModal = ({ request }: { request: PermissionRequestOutput }) => {
  const color = useColor();
  const addConnectionToBeaconSlice = useAddBeaconConnection();
  const getAccount = useGetImplicitAccount();
  const { goBack } = useDynamicModalContext();
  const { handleAsyncAction } = useAsyncActionHandler();
  const form = useAppForm({
    defaultValues: { address: "" },
  });
  const isValid = useFormSelector(form.store, state => state.canSubmit && state.isValid);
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
    <ModalContent>
      <ModalHeader marginBottom="24px">
        <Flex alignItems="center" justifyContent="center">
          Permission request
        </Flex>
        <Text marginTop="10px" color={color("700")} textAlign="center" size="sm">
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
          backgroundColor={color("100")}
        >
          <AspectRatio width="60px" marginRight="12px" ratio={1}>
            <Image
              borderRadius="4px"
              objectFit="cover"
              fallback=<CodeSandboxIcon width="36px" height="36px" />
              {...(request.appMetadata.icon !== undefined ? { src: request.appMetadata.icon } : {})}
            />
          </AspectRatio>
          <Heading size="sm">{request.appMetadata.name}</Heading>
        </Flex>

        <Flex alignItems="center" justifyContent="space-between" marginTop="12px">
          <Flex alignItems="center" gap="4px">
            <Text size="sm">Suspicious DApp? </Text>
            <Link
              fontSize="14px"
              textDecoration="underline"
              href="mailto:support@maroni.wtf"
              isExternal
            >
              Report
            </Link>
          </Flex>
          <Flex alignItems="center" justifyContent="center">
            <Heading marginRight="4px" color={color("700")} size="md">
              Network:
            </Heading>
            <Text color={color("700")} fontWeight="400">
              {request.network.type.charAt(0).toUpperCase() +
                request.network.type.slice(1).toLowerCase()}
            </Text>
          </Flex>
        </Flex>

        <Text marginTop="16px" color={color("700")} data-testid="requested-scopes" size="sm">
          {connectScopesText(request.appMetadata.name, scopes)}
        </Text>
        {unsupportedText && (
          <Text marginTop="8px" color={color("700")} data-testid="unsupported-scopes" size="sm">
            {unsupportedText}
          </Text>
        )}

        <Accordion marginTop="16px" allowToggle={true}>
          <AccordionItem background={color("100")} border="none" borderRadius="8px">
            <AccordionButton borderRadius="full">
              <Heading flex="1" textAlign="left" marginY="10px" size="md">
                Request
              </Heading>
              <AccordionIcon />
            </AccordionButton>
            <AccordionPanel padding="10px 0 0">
              <JsValueWrap overflow="auto" maxHeight="250px" value={request} />
            </AccordionPanel>
          </AccordionItem>
        </Accordion>

        <form.AppForm>
          <FormFieldControl marginTop="24px" name="address">
            <OwnedImplicitAccountsAutocomplete
              allowUnknown={false}
              inputName="address"
              label="Select Account"
            />
          </FormFieldControl>
        </form.AppForm>
      </ModalBody>
      <ModalFooter>
        <Button width="100%" isDisabled={!isValid} onClick={grant} variant="primary">
          Allow
        </Button>
      </ModalFooter>
    </ModalContent>
  );
};

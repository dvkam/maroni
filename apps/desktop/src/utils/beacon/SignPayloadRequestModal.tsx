import {
  Box,
  Flex,
  Heading,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Switch,
  Text,
  useToast,
} from "@maroni/components/ui";
import {
  BeaconMessageType,
  type SignPayloadRequestOutput,
  type SignPayloadResponseInput,
} from "@ecadlabs/beacon-wallet";
import { type TezosToolkit } from "@taquito/taquito";
import {
  WhatChangesCard,
  checkMessageToSign,
  isSigningGated,
  useContentOverflow,
  useDynamicModalContext,
} from "@maroni/components";
import { decodeBeaconPayload } from "@maroni/core";
import { WalletClient, useGetImplicitAccount } from "@maroni/state";
import { useId, useState } from "react";

import { SignButton } from "../../components/SendFlow/SignButton";
import colors from "../../style/colors";

export const SignPayloadRequestModal = ({ request }: { request: SignPayloadRequestOutput }) => {
  const { goBack } = useDynamicModalContext();
  const getAccount = useGetImplicitAccount();
  const signerAccount = getAccount(request.sourceAddress);
  const toast = useToast();
  const [showRaw, setShowRaw] = useState(false);
  const [riskAcknowledged, setRiskAcknowledged] = useState(false);
  const payloadBox = useContentOverflow();
  const scrollHintId = useId();

  const { result: parsedPayload, error: parsingError } = decodeBeaconPayload(
    request.payload,
    request.signingType
  );
  // Beacon vouches for no site: the app's metadata is its own claim, so no origin is passed.
  const check = checkMessageToSign({
    payload: request.payload,
    signingType: request.signingType,
  });

  const sign = async (tezosToolkit: TezosToolkit) => {
    const result = await tezosToolkit.signer.sign(request.payload);

    const response: SignPayloadResponseInput = {
      type: BeaconMessageType.SignPayloadResponse,
      id: request.id,
      signingType: request.signingType,
      signature: result.prefixSig,
    };

    await WalletClient.respond(response);

    toast({
      description: "Payload signed",
      status: "success",
    });
    goBack();
  };

  return (
    <ModalContent>
      <ModalHeader marginBottom="32px" textAlign="center">
        Sign Payload Request
        <Text marginTop="10px" color={colors.gray[400]} textAlign="center" size="sm">
          {request.appMetadata.name} asks you to sign this payload.
        </Text>
      </ModalHeader>
      <ModalCloseButton />

      <ModalBody>
        <Flex justifyContent="space-between" marginBottom="12px">
          <Heading size="l">Payload</Heading>

          {!parsingError && (
            <Flex alignItems="center" gap="4px">
              <Text>Raw</Text>
              <Switch onChange={() => setShowRaw(val => !val)} />
            </Flex>
          )}
        </Flex>
        {/* Everything signed must be readable: long words and hex wrap instead of running past
            the box, and a payload taller than the box scrolls inside it and says so. */}
        <Box
          ref={payloadBox.ref}
          overflowY="auto"
          maxHeight="300px"
          padding="15px"
          border="1px solid"
          borderColor={colors.gray[500]}
          borderRadius="4px"
          aria-describedby={payloadBox.overflows ? scrollHintId : undefined}
          aria-label="Payload"
          backgroundColor={colors.gray[800]}
          role="region"
          tabIndex={0}
        >
          {/* A message takes its direction from its own first letters, apart from the dialog:
              a right-to-left message reads right to left and moves none of the dialog's labels. */}
          <Text
            color={colors.gray[450]}
            whiteSpace="pre-wrap"
            overflowWrap="anywhere"
            data-testid="payload"
            dir="auto"
            size="md"
          >
            {showRaw ? request.payload : parsedPayload.trim()}
          </Text>
        </Box>
        {payloadBox.overflows && (
          <Text id={scrollHintId} marginTop="4px" color="text.secondary" size="xs">
            Scroll the box to read the whole payload.
          </Text>
        )}
        {/* Bytes that are not text are ordinary here; the check below says whether they matter. */}
        {parsingError && (
          <Text marginTop="4px" color="text.secondary" size="xs">
            This is not readable text. It is shown as hexadecimal.
          </Text>
        )}

        <Box marginTop="16px">
          <WhatChangesCard
            acknowledged={riskAcknowledged}
            check={check}
            onAcknowledgedChange={setRiskAcknowledged}
          />
        </Box>
      </ModalBody>

      <ModalFooter justifyContent="center" display="flex" padding="16px 0 0 0">
        <SignButton
          isDisabled={isSigningGated(check, riskAcknowledged)}
          isOffChainSign
          onSubmit={sign}
          signer={signerAccount}
          text="Sign"
        />
      </ModalFooter>
    </ModalContent>
  );
};

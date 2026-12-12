import {
  AspectRatio,
  Box,
  Flex,
  Heading,
  Image,
  ModalBody,
  ModalContent,
  ModalFooter,
  Switch,
  Text,
} from "@maroni/components/ui";
import { type SignPayloadResponseInput } from "@ecadlabs/beacon-wallet";
import { type TezosToolkit } from "@taquito/taquito";
import {
  WhatChangesCard,
  checkMessageToSign,
  isSigningGated,
  useContentOverflow,
  useDynamicModalContext,
} from "@maroni/components";
import { decodeBeaconPayload } from "@maroni/core";
import { WalletClient, WcScenarioType, useValidateWcRequest, walletKit } from "@maroni/state";
import { BeaconMessageType, useCustomToast } from "@maroni/utils";
import { formatJsonRpcResult } from "@walletconnect/jsonrpc-utils";
import { useId, useState } from "react";

import { CodeSandboxIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { SignButton } from "../SendFlow/SignButton";
import { SignPageHeader } from "../SendFlow/SignPageHeader";
import { type SignPayloadProps } from "../SendFlow/utils";
import { VerifyInfobox } from "../WalletConnect/VerifyInfobox";

export const SignPayloadRequestModal = ({ opts }: { opts: SignPayloadProps }) => {
  const { goBack } = useDynamicModalContext();
  const validateWcRequest = useValidateWcRequest();
  const toast = useCustomToast();
  const color = useColor();
  const [showRaw, setShowRaw] = useState(false);
  const [riskAcknowledged, setRiskAcknowledged] = useState(false);
  const payloadBox = useContentOverflow();
  const scrollHintId = useId();

  const { result: parsedPayload, error: parsingError } = decodeBeaconPayload(
    opts.payload,
    opts.signingType
  );
  // Beacon vouches for no site, so only a WalletConnect request carries a verified origin.
  const check = checkMessageToSign({
    payload: opts.payload,
    signingType: opts.signingType,
    verifiedOrigin: opts.verifiedOrigin,
  });

  const sign = async (tezosToolkit: TezosToolkit) => {
    const result = await tezosToolkit.signer.sign(opts.payload);

    if (opts.requestId.sdkType === "beacon") {
      const response: SignPayloadResponseInput = {
        type: BeaconMessageType.SignPayloadResponse,
        id: opts.requestId.id.toString(),
        signingType: opts.signingType,
        signature: result.prefixSig,
      };
      await WalletClient.respond(response);
    } else {
      validateWcRequest("request", opts.requestId.id, WcScenarioType.APPROVE, goBack);
      const response = formatJsonRpcResult(opts.requestId.id, { signature: result.prefixSig });
      await walletKit.respondSessionRequest({ topic: opts.requestId.topic, response });
    }

    toast({
      description: "Payload signed",
      status: "success",
    });
    goBack();
  };

  return (
    <ModalContent>
      <SignPageHeader isOffChainSign title="Sign payload request">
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
              {...(opts.appIcon !== undefined ? { src: opts.appIcon } : {})}
            />
          </AspectRatio>
          <Heading data-testid="app-name" size="sm">
            {opts.appName}
          </Heading>
        </Flex>
      </SignPageHeader>

      {opts.requestId.sdkType === "walletconnect" ? (
        <VerifyInfobox
          isScam={opts.isScam ?? false}
          validationStatus={opts.validationStatus ?? "UNKNOWN"}
        />
      ) : null}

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
          borderColor={color("300")}
          borderRadius="4px"
          aria-describedby={payloadBox.overflows ? scrollHintId : undefined}
          aria-label="Payload"
          backgroundColor={color("100")}
          role="region"
          tabIndex={0}
        >
          {/* A message takes its direction from its own first letters, apart from the dialog:
              a right-to-left message reads right to left and moves none of the dialog's labels. */}
          <Text
            color={color("600")}
            whiteSpace="pre-wrap"
            overflowWrap="anywhere"
            data-testid="payload"
            dir="auto"
            size="md"
          >
            {showRaw ? opts.payload : parsedPayload.trim()}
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
          signer={opts.signer}
          text="Sign"
        />
      </ModalFooter>
    </ModalContent>
  );
};

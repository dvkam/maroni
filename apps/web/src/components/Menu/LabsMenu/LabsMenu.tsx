import { Box, Button, Flex, Heading, Input, Switch, Text, VStack } from "@maroni/components/ui";
import {
  isCanonicalShadownet,
  useLabsSettings,
  useSelectedNetwork,
  useSetTzelEnabled,
  useSetTzelEndpoints,
} from "@maroni/state";
import { useState } from "react";

import { useColor } from "../../../styles/useColor";
import { useIsAccountVerified } from "../../Onboarding/VerificationFlow";
import { DrawerContentWrapper } from "../DrawerContentWrapper";

const isValidLabsEndpoint = (raw: string): boolean => {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.search || parsed.hash) {
      return false;
    }
    const isHttps = parsed.protocol === "https:";
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    return isHttps || isLocalHttp;
  } catch {
    return false;
  }
};

export const LabsMenu = () => {
  const color = useColor();
  const network = useSelectedNetwork();
  const isAccountVerified = useIsAccountVerified();
  const { tzelEnabled, tzelProverUrl, tzelDetectionUrl } = useLabsSettings();
  const setTzelEnabled = useSetTzelEnabled();
  const setTzelEndpoints = useSetTzelEndpoints();

  const [proverUrl, setProverUrl] = useState(tzelProverUrl);
  const [detectionUrl, setDetectionUrl] = useState(tzelDetectionUrl);
  const [endpointError, setEndpointError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const isShadownet = isCanonicalShadownet(network);

  const handleSaveEndpoints = () => {
    if (!isValidLabsEndpoint(proverUrl) || !isValidLabsEndpoint(detectionUrl)) {
      setEndpointError(
        "Endpoints must be valid HTTPS URLs (or http://localhost) without query strings or fragments."
      );
      return;
    }
    setEndpointError(null);
    setTzelEndpoints(proverUrl, detectionUrl);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <DrawerContentWrapper title="Labs (Shadownet Only)">
      <VStack alignItems="stretch" gap="20px" marginTop="20px">
        <Box
          padding="12px"
          border="1px solid"
          borderColor={color("300")}
          borderRadius="12px"
          background={color("100")}
        >
          <Text color={color("900")} fontSize="13px">
            Experimental post-quantum features are strictly restricted to Shadownet and lazy-loaded
            only when enabled. Never use for real value.
          </Text>
        </Box>

        <Flex alignItems="center" justifyContent="space-between" gap="12px">
          <Box>
            <Heading color={color("900")} size="md">
              TzEL Private PQ Vault
            </Heading>
            <Text color={color("700")} fontSize="12px">
              Post-quantum private payments via delegated STARK prover (Shadownet only).
            </Text>
          </Box>
          <Switch
            aria-label="Toggle TzEL Labs (Shadownet Only)"
            data-umami-control="Toggle TzEL Labs (Shadownet Only)"
            isChecked={tzelEnabled}
            onChange={() => setTzelEnabled(!tzelEnabled)}
          />
        </Flex>

        {tzelEnabled && !isShadownet && (
          <Text color={color("700")} fontSize="12px" role="status">
            Current network is {network.name}.{" "}
            {isAccountVerified
              ? "Switch to Shadownet in Network settings to activate the Private PQ Vault."
              : "Verify your account, then switch to Shadownet in Network settings to activate the Private PQ Vault."}
          </Text>
        )}

        <VStack alignItems="stretch" gap="10px">
          {endpointError && (
            <Text color={color("900")} fontSize="12px" role="alert">
              {endpointError}
            </Text>
          )}
          <Box>
            <Text color={color("700")} fontSize="12px" marginBottom="4px">
              Delegated Prover URL
            </Text>
            <Input
              aria-label="TzEL Prover URL"
              data-umami-control="TzEL Prover URL"
              onChange={event => setProverUrl(event.target.value)}
              value={proverUrl}
            />
          </Box>
          <Box>
            <Text color={color("700")} fontSize="12px" marginBottom="4px">
              Watch-Only Detection Service URL
            </Text>
            <Input
              aria-label="TzEL Detection Service URL"
              data-umami-control="TzEL Detection Service URL"
              onChange={event => setDetectionUrl(event.target.value)}
              value={detectionUrl}
            />
          </Box>
          <Button
            data-umami-control="Save TzEL Endpoints"
            onClick={handleSaveEndpoints}
            variant="secondary"
          >
            {savedNotice ? "Endpoints Saved" : "Save Endpoints"}
          </Button>
        </VStack>
      </VStack>
    </DrawerContentWrapper>
  );
};

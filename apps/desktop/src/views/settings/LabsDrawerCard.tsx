import {
  Box,
  Button,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerOverlay,
  Flex,
  Heading,
  Input,
  Switch,
  Text,
  VStack,
  useDisclosure,
} from "@maroni/components/ui";
import {
  useLabsSettings,
  useSelectedNetwork,
  useSetTzelEnabled,
  useSetTzelEndpoints,
} from "@maroni/state";
import { useState } from "react";

import { SettingsCardWithDrawerIcon } from "../../components/ClickableCard";
import { DrawerTopButtons } from "../../components/DrawerTopButtons";
import colors from "../../style/colors";

export const LabsDrawerCard = () => {
  const { isOpen, onClose: closeDrawer, onOpen } = useDisclosure();

  return (
    <>
      <SettingsCardWithDrawerIcon
        left="Labs (Shadownet Only)"
        isSelected={isOpen}
        onClick={onOpen}
      />
      <Drawer blockScrollOnMount={false} isOpen={isOpen} onClose={closeDrawer} placement="right">
        <DrawerOverlay />
        <DrawerContent>
          <DrawerBody>
            <DrawerTopButtons onClose={closeDrawer} />
            <LabsDrawerBody />
          </DrawerBody>
        </DrawerContent>
      </Drawer>
    </>
  );
};

const LabsDrawerBody = () => {
  const network = useSelectedNetwork();
  const { tzelEnabled, tzelProverUrl, tzelDetectionUrl } = useLabsSettings();
  const setTzelEnabled = useSetTzelEnabled();
  const setTzelEndpoints = useSetTzelEndpoints();

  const [proverUrl, setProverUrl] = useState(tzelProverUrl);
  const [detectionUrl, setDetectionUrl] = useState(tzelDetectionUrl);
  const [savedNotice, setSavedNotice] = useState(false);

  const isShadownet = network.name.toLowerCase() === "shadownet";

  const handleSave = () => {
    setTzelEndpoints(proverUrl, detectionUrl);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <Flex flexDirection="column" gap="20px">
      <Heading size="xl">Labs (Shadownet Only)</Heading>
      <Text color={colors.gray[400]} size="sm">
        Experimental post-quantum features are restricted to Shadownet and lazy-loaded only when
        enabled. Never use for real value.
      </Text>

      <Flex alignItems="center" justifyContent="space-between" gap="12px">
        <Box>
          <Heading size="md">TzEL Private PQ Vault</Heading>
          <Text color={colors.gray[400]} size="sm">
            Post-quantum private payments via delegated STARK prover.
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
        <Text color={colors.gray[400]} size="sm" role="status">
          Current network is {network.name}. Switch to Shadownet in Network settings to activate the
          Private PQ Vault.
        </Text>
      )}

      <VStack alignItems="stretch" gap="10px">
        <Box>
          <Text color={colors.gray[400]} size="sm" marginBottom="4px">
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
          <Text color={colors.gray[400]} size="sm" marginBottom="4px">
            Watch-Only Detection Service URL
          </Text>
          <Input
            aria-label="TzEL Detection Service URL"
            data-umami-control="TzEL Detection Service URL"
            onChange={event => setDetectionUrl(event.target.value)}
            value={detectionUrl}
          />
        </Box>
        <Button data-umami-control="Save TzEL Endpoints" onClick={handleSave} variant="tertiary">
          {savedNotice ? "Endpoints Saved" : "Save Endpoints"}
        </Button>
      </VStack>
    </Flex>
  );
};

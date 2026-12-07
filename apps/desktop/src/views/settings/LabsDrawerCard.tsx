import {
  Box,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerOverlay,
  Flex,
  Heading,
  Switch,
  Text,
  useDisclosure,
} from "@maroni/components/ui";
import {
  isCanonicalShadownet,
  useLabsSettings,
  useSelectedNetwork,
  useSetTzelEnabled,
} from "@maroni/state";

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
  const { tzelEnabled } = useLabsSettings();
  const setTzelEnabled = useSetTzelEnabled();

  return (
    <Flex flexDirection="column" gap="20px">
      <Heading size="xl">Labs (Shadownet Only)</Heading>
      <Text color={colors.gray[400]} size="sm">
        Experimental. Use test XTZ on Shadownet.
      </Text>

      <Flex alignItems="center" justifyContent="space-between" gap="12px">
        <Box>
          <Heading size="md">TzEL native wallet</Heading>
          <Text color={colors.gray[400]} size="sm">
            Sign using the separately installed upstream wallet on the original device.
          </Text>
        </Box>
        <Switch
          aria-label="Toggle TzEL Labs (Shadownet Only)"
          data-umami-control="Toggle TzEL Labs (Shadownet Only)"
          isChecked={tzelEnabled}
          onChange={() => setTzelEnabled(!tzelEnabled)}
        />
      </Flex>

      {tzelEnabled && !isCanonicalShadownet(network) && (
        <Text color={colors.gray[400]} size="sm" role="status">
          Switch to Shadownet in Network settings to open the TzEL wallet.
        </Text>
      )}
    </Flex>
  );
};

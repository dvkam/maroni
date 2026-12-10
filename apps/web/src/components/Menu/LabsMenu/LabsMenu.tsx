import { Box, Flex, Heading, Switch, Text, VStack } from "@maroni/components/ui";
import {
  isCanonicalShadownet,
  useLabsSettings,
  useSelectedNetwork,
  useSetTzelEnabled,
} from "@maroni/state";

import { useColor } from "../../../styles/useColor";
import { useIsAccountVerified } from "../../Onboarding/VerificationFlow";
import { DrawerContentWrapper } from "../DrawerContentWrapper";

export const LabsMenu = () => {
  const color = useColor();
  const network = useSelectedNetwork();
  const isAccountVerified = useIsAccountVerified();
  const { tzelEnabled } = useLabsSettings();
  const setTzelEnabled = useSetTzelEnabled();

  return (
    <DrawerContentWrapper title="Labs (Shadownet Only)">
      <VStack alignItems="stretch" gap="20px" marginTop="20px">
        <Flex alignItems="center" justifyContent="space-between" gap="12px">
          <Box>
            <Heading color={color("900")} size="md">
              TzEL watch wallet
            </Heading>
            <Text color={color("700")} fontSize="12px">
              View incoming notes from a Shadownet watch-wallet snapshot. Sign using the native
              wallet on the original device.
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
          <Text color={color("700")} fontSize="12px" role="status">
            {isAccountVerified
              ? "Switch to Shadownet in Network settings to open the TzEL watch wallet."
              : "Verify your account, then switch to Shadownet in Network settings to open the TzEL watch wallet."}
          </Text>
        )}
      </VStack>
    </DrawerContentWrapper>
  );
};

import { Box, Button, Text } from "@maroni/components/ui";
import { useEffect, useState } from "react";

import { FlipForwardEnergy } from "../assets/icons";
import colors from "../style/colors";

/**
 * Button component to allow users see and download app update when available.
 */
export const UpdateAppButton = () => {
  const [isAppUpdateAvailable, setIsAppUpdateAvailable] = useState(false);

  // Listen to event from electron on having update available.
  useEffect(() => {
    const electronAPI = (window as { electronAPI?: Window["electronAPI"] }).electronAPI;
    if (electronAPI) {
      electronAPI.onAppUpdateDownloaded(() => setIsAppUpdateAvailable(true));
    }
  }, []);

  const startUpdate = () => {
    const electronAPI = (window as { electronAPI?: Window["electronAPI"] }).electronAPI;
    if (electronAPI) {
      electronAPI.installAppUpdateAndQuit();
    }
  };

  return isAppUpdateAvailable ? (
    <Box marginTop="24px" marginBottom="6px">
      <Button
        justifyContent="flex-start"
        width="100%"
        height="32px"
        paddingTop="7px"
        paddingRight="8px"
        paddingBottom="7px"
        paddingLeft="8px"
        color={colors.black}
        background={colors.green}
        _hover={{
          color: colors.black,
          background: colors.greenL,
        }}
        onClick={startUpdate}
      >
        <FlipForwardEnergy />
        <Text marginLeft="4px" size="sm">
          Update Maroni
        </Text>
      </Button>
    </Box>
  ) : null;
};

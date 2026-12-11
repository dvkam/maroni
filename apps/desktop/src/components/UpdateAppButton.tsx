import { Box, Button, Text, useToast } from "@maroni/components/ui";
import { useEffect, useState } from "react";

import { FlipForwardEnergy } from "../assets/icons";
import colors from "../style/colors";

type AnnouncedUpdate = { version: string; releasePage: string };

const buttonStyle = {
  justifyContent: "flex-start",
  width: "100%",
  height: "32px",
  paddingTop: "7px",
  paddingRight: "8px",
  paddingBottom: "7px",
  paddingLeft: "8px",
  color: colors.black,
  background: colors.green,
  _hover: {
    color: colors.black,
    background: colors.greenL,
  },
} as const;

/**
 * Button component to allow users see and download app update when available.
 *
 * A build that cannot verify an update (see public/updatePolicy.js) does not download it; the
 * user is only told about the newer version and can open its release page.
 */
export const UpdateAppButton = () => {
  const toast = useToast();
  const [isAppUpdateAvailable, setIsAppUpdateAvailable] = useState(false);
  const [announcedUpdate, setAnnouncedUpdate] = useState<AnnouncedUpdate | null>(null);

  // Listen to event from electron on having update available.
  useEffect(() => {
    const electronAPI = (window as { electronAPI?: Window["electronAPI"] }).electronAPI;
    if (electronAPI) {
      electronAPI.onAppUpdateAnnounced(setAnnouncedUpdate);
      electronAPI.onAppUpdateDownloaded(() => setIsAppUpdateAvailable(true));
    }
  }, []);

  const startUpdate = () => {
    const electronAPI = (window as { electronAPI?: Window["electronAPI"] }).electronAPI;
    if (electronAPI) {
      electronAPI.installAppUpdateAndQuit().catch(() =>
        toast({
          description: "Maroni couldn't install the update. Restart Maroni and try again.",
          status: "error",
        })
      );
    }
  };

  if (isAppUpdateAvailable) {
    return (
      <Box marginTop="24px" marginBottom="6px">
        <Button {...buttonStyle} onClick={startUpdate}>
          <FlipForwardEnergy />
          <Text marginLeft="4px" size="sm">
            Update Maroni
          </Text>
        </Button>
      </Box>
    );
  }

  if (announcedUpdate) {
    return (
      <Box marginTop="24px" marginBottom="6px">
        <Text marginBottom="6px" size="sm">
          Version {announcedUpdate.version} is available.
        </Text>
        <Button
          {...buttonStyle}
          // The main process opens it in the system browser (see public/navigationPolicy.js).
          onClick={() => window.open(announcedUpdate.releasePage, "_blank", "noopener,noreferrer")}
        >
          <Text size="sm">Open release page</Text>
        </Button>
      </Box>
    );
  }

  return null;
};

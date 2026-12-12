import { Box, Text } from "@maroni/components/ui";
import { useSyncExternalStore } from "react";

const subscribe = (callback: () => void) => {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
};

const getSnapshot = () => (typeof navigator === "undefined" ? true : navigator.onLine);
const getServerSnapshot = () => true;

export const OfflineBanner = () => {
  const isOnline = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  if (isOnline) {
    return null;
  }

  return (
    <Box
      width="100%"
      paddingX="16px"
      paddingY="8px"
      color="white"
      background="warning"
      textAlign="center"
      aria-live="polite"
      data-testid="offline-banner"
      role="status"
    >
      <Text color="white" fontWeight="600" size="sm">
        Offline — showing cached balances. Sending and syncing require a network connection.
      </Text>
    </Box>
  );
};

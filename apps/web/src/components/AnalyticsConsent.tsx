import { Button, Flex, Text } from "@chakra-ui/react";
import { useEffect, useState } from "react";

import { startGoogleAnalytics } from "../utils/analytics";
import { getAnalyticsConsent, setAnalyticsConsent } from "../utils/analyticsConsent";
import { startHotjar } from "../utils/hotjar";

export const AnalyticsConsent = () => {
  const [consent, setConsent] = useState(getAnalyticsConsent);
  const [showOptions, setShowOptions] = useState(!consent);

  useEffect(() => {
    if (consent === "allowed") {
      startGoogleAnalytics();
      void startHotjar();
    }
  }, [consent]);

  const choose = (allowed: boolean) => {
    setAnalyticsConsent(allowed);
    if (!allowed && consent === "allowed") {
      window.location.reload();
      return;
    }
    setConsent(getAnalyticsConsent());
    setShowOptions(false);
  };

  return (
    <Flex
      position="fixed"
      zIndex="popover"
      right="4"
      bottom="4"
      alignItems="center"
      flexWrap="wrap"
      gap="2"
      padding="3"
      background="chakra-body-bg"
      borderWidth="1px"
      borderRadius="md"
      aria-label="Analytics preferences"
    >
      {showOptions ? (
        <>
          <Text fontSize="sm">Allow optional Google Analytics and Hotjar?</Text>
          <Button onClick={() => choose(true)} size="sm">
            Allow analytics
          </Button>
          <Button onClick={() => choose(false)} size="sm">
            Decline analytics
          </Button>
        </>
      ) : (
        <Button onClick={() => setShowOptions(true)} size="sm" variant="ghost">
          Analytics preferences
        </Button>
      )}
    </Flex>
  );
};

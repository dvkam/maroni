import { Button, Flex, Text } from "@maroni/components/ui";
import { useEffect, useState } from "react";

import { startGoogleAnalytics } from "../utils/analytics";
import {
  ANALYTICS_CONSENT_KEY,
  getAnalyticsConsent,
  setAnalyticsConsent,
} from "../utils/analyticsConsent";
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

  useEffect(() => {
    const syncConsent = (event: StorageEvent) => {
      if (event.key !== ANALYTICS_CONSENT_KEY) {
        return;
      }
      const nextConsent = getAnalyticsConsent();
      if (nextConsent !== "allowed" && consent === "allowed") {
        window.location.reload();
        return;
      }
      setConsent(nextConsent);
      setShowOptions(!nextConsent);
    };
    window.addEventListener("storage", syncConsent);
    return () => window.removeEventListener("storage", syncConsent);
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
      zIndex="sticky"
      right="16px"
      bottom="12px"
      alignItems="center"
      flexWrap="wrap"
      gap="2"
      maxWidth="calc(100vw - 32px)"
      padding="2"
      paddingX="3"
      color="gray.900"
      background="white"
      borderWidth="1px"
      borderRadius="md"
      aria-label="Analytics preferences"
      boxShadow="0 4px 16px rgba(0, 0, 0, 0.16)"
    >
      {showOptions ? (
        <>
          <Text fontSize="sm">Allow optional Google Analytics and Hotjar?</Text>
          <Button color="inherit" onClick={() => choose(true)} size="sm">
            Allow analytics
          </Button>
          <Button color="inherit" onClick={() => choose(false)} size="sm">
            Decline analytics
          </Button>
        </>
      ) : (
        <Button color="inherit" onClick={() => setShowOptions(true)} size="sm" variant="ghost">
          Analytics preferences
        </Button>
      )}
    </Flex>
  );
};

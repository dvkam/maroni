import { useCallback } from "react";

import { STRINGS } from "../../constants";
import { useOnboardingAuth } from "../../services/auth";
import { openBrowser } from "../../utils/browserUtils";

export const useOnboardingData = () => {
  const socialLoginHandlers = useOnboardingAuth();

  const openTerms = useCallback(() => openBrowser("https://umamiwallet.com/tos.html"), []);

  const openPrivacy = useCallback(
    () => openBrowser("https://umamiwallet.com/privacypolicy.html"),
    []
  );

  return {
    strings: STRINGS,
    openTerms,
    openPrivacy,
    ...socialLoginHandlers,
  };
};

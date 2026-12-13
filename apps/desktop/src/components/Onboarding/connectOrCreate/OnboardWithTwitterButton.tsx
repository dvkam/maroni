import { IconButton } from "@maroni/components/ui";

import { type SocialButtonProps, useOnboardWithSocial } from "./useOnboardWithSocial";
import { TwitterIcon } from "../../../assets/icons";

export const OnboardWithTwitterButton = ({ onAuth, onPasswordNeeded }: SocialButtonProps) => {
  const { isLoading, onboard } = useOnboardWithSocial("twitter", onAuth, onPasswordNeeded);

  return (
    <IconButton
      color="black"
      aria-label="Twitter SSO"
      data-testid="login-button-twitter"
      icon=<TwitterIcon fill="currentColor" />
      isLoading={isLoading}
      onClick={onboard}
      variant="socialLogin"
    />
  );
};

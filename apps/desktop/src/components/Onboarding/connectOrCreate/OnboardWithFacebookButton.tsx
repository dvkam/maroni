import { IconButton } from "@maroni/components/ui";

import { type SocialButtonProps, useOnboardWithSocial } from "./useOnboardWithSocial";
import { FacebookIcon } from "../../../assets/icons";

export const OnboardWithFacebookButton = ({ onAuth, onPasswordNeeded }: SocialButtonProps) => {
  const { isLoading, onboard } = useOnboardWithSocial("facebook", onAuth, onPasswordNeeded);

  return (
    <IconButton
      aria-label="Facebook SSO"
      data-testid="login-button-facebook"
      icon=<FacebookIcon />
      isLoading={isLoading}
      onClick={onboard}
      variant="socialLogin"
    />
  );
};

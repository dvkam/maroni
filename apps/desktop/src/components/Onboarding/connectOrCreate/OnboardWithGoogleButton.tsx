import { IconButton } from "@maroni/components/ui";

import { type SocialButtonProps, useOnboardWithSocial } from "./useOnboardWithSocial";
import { GoogleIcon } from "../../../assets/icons";

export const OnboardWithGoogleButton = ({ onAuth, onPasswordNeeded }: SocialButtonProps) => {
  const { isLoading, onboard } = useOnboardWithSocial("google", onAuth, onPasswordNeeded);

  return (
    <IconButton
      aria-label="Google SSO"
      data-testid="login-button-google"
      icon=<GoogleIcon />
      isLoading={isLoading}
      onClick={onboard}
      variant="socialLogin"
    />
  );
};

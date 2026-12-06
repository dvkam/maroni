import { type ButtonProps, IconButton } from "@maroni/components/ui";

import { useOnboardWithSocial } from "./useOnboardWithSocial";
import { GoogleIcon } from "../../../assets/icons";

export const OnboardWithGoogleButton = ({
  onAuth,
  ...props
}: { onAuth?: () => void } & ButtonProps) => {
  const { isLoading, onboard } = useOnboardWithSocial("google", onAuth);

  return (
    <IconButton
      boxSize="full"
      data-testid="login-button-google"
      icon=<GoogleIcon width="60px" height="60px" />
      isLoading={isLoading}
      onClick={onboard}
      variant="socialLogin"
      {...props}
      aria-label={props["aria-label"] ?? "Google SSO"}
    />
  );
};

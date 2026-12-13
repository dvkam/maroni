import { IconButton } from "@maroni/components/ui";

import { type SocialButtonProps, useOnboardWithSocial } from "./useOnboardWithSocial";
import { RedditIcon } from "../../../assets/icons";

export const OnboardWithRedditButton = ({ onAuth, onPasswordNeeded }: SocialButtonProps) => {
  const { isLoading, onboard } = useOnboardWithSocial("reddit", onAuth, onPasswordNeeded);

  return (
    <IconButton
      aria-label="Reddit SSO"
      data-testid="login-button-reddit"
      icon=<RedditIcon />
      isLoading={isLoading}
      onClick={onboard}
      variant="socialLogin"
    />
  );
};

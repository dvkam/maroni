import { type ButtonProps, IconButton } from "@maroni/components/ui";

import { useOnboardWithSocial } from "./useOnboardWithSocial";
import { RedditIcon } from "../../../assets/icons";

export const OnboardWithRedditButton = ({
  onAuth,
  ...props
}: { onAuth?: () => void } & ButtonProps) => {
  const { isLoading, onboard } = useOnboardWithSocial("reddit", onAuth);

  return (
    <IconButton
      boxSize="full"
      data-testid="login-button-reddit"
      icon=<RedditIcon width="30px" height="30px" />
      isLoading={isLoading}
      onClick={onboard}
      variant="socialLogin"
      {...props}
      aria-label={props["aria-label"] ?? "Reddit SSO"}
    />
  );
};

import { IconButton } from "@maroni/components/ui";

import { type SocialButtonProps, useOnboardWithSocial } from "./useOnboardWithSocial";
import { EmailIcon } from "../../../assets/icons";
import colors from "../../../style/colors";

// eslint-disable-next-line import/no-unused-modules
export const OnboardWithEmailButton = ({ onAuth, onPasswordNeeded }: SocialButtonProps) => {
  const { isLoading, onboard } = useOnboardWithSocial("email", onAuth, onPasswordNeeded);

  return (
    <IconButton
      color="black"
      _hover={{ color: "white", background: colors.gray[600] }}
      aria-label="Email SSO"
      data-testid="login-button-email"
      icon=<EmailIcon fill="currentColor" />
      isLoading={isLoading}
      onClick={onboard}
      variant="socialLogin"
    />
  );
};

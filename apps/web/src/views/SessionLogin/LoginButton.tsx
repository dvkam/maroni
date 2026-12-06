import { Box, Button, Flex, Heading, Icon } from "@maroni/components/ui";
import { type IDP } from "@maroni/social-auth";
import { type SVGProps } from "react";

import { FacebookIcon, GoogleIcon, RedditIcon, TwitterIcon } from "../../assets/icons";
type LoginButtonProps = {
  idp: IDP;
  prefix?: string;
  onSubmit: () => Promise<void>;
  isLoading?: boolean;
};

export const LoginButton = ({ idp, prefix, onSubmit, isLoading }: LoginButtonProps) => (
  <Button
    position="relative"
    width="100%"
    height="62px"
    padding="0px"
    border="none"
    borderRadius="100px"
    data-testid="social-login-button"
    isLoading={Boolean(isLoading)}
    onClick={onSubmit}
  >
    <Box position="absolute" top="50%" left="12px" transform="translateY(-50%)">
      <LogoIconWithBackground idp={idp} />
    </Box>
    <Heading flex="1" lineHeight="18px" textAlign="center" size="lg">
      {prefix ? `${prefix} ${socialLabel(idp)}` : socialLabel(idp)}
    </Heading>
  </Button>
);

const LogoIconWithBackground = ({ idp }: { idp: IDP }) => (
  <Flex
    alignItems="center"
    justifyContent="center"
    width="36px"
    height="36px"
    background="black"
    borderRadius="50%"
    filter="drop-shadow(0px 0px 12px rgba(45, 55, 72, 0.08))"
  >
    <Icon
      as={LogoIcon}
      aria-label="Social login button"
      data-testid="login-button-social"
      idp={idp}
    />
  </Flex>
);

const LogoIcon = ({ idp, props }: { idp: IDP; props: SVGProps<SVGSVGElement> }) => {
  switch (idp) {
    case "facebook":
      return <FacebookIcon {...props} />;
    case "google":
      return <GoogleIcon {...props} />;
    case "twitter":
      return <TwitterIcon {...props} />;
    case "reddit":
      return <RedditIcon {...props} />;
    case "apple":
    case "email":
      return null;
  }
};

const socialLabel = (idp: IDP) => {
  switch (idp) {
    case "facebook":
      return "Facebook";
    case "google":
      return "Google";
    case "twitter":
      return "X";
    case "reddit":
      return "Reddit";
    case "apple":
    case "email":
      return "";
  }
};

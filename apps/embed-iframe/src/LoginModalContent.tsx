import { Box, Center, Heading, Text, VStack } from "@maroni/components/ui";
import { InMemorySigner } from "@taquito/signer";
import { type TypeOfLogin } from "@trilitech-umami/umami-embed";
import * as Auth from "@maroni/social-auth";

import { getLogger } from "@maroni/utils";
import { useEffect, useEffectEvent } from "react";

import { MaroniLogoIcon, TezosLogoIcon } from "./assets/icons";

import { getErrorContext } from "./imported/utils/getErrorContext";
import { withTimeout } from "./imported/utils/withTimeout";
import { LoginButtonComponent } from "./LoginButtonComponent";
import { sendLoginErrorResponse, sendResponse } from "./utils";
import { useEmbedApp } from "./EmbedAppContext";
import { useColor } from "./imported/style/useColor";

import { useLoginModalContext } from "./LoginModalContext";

const LOGIN_TIMEOUT = 3 * 60 * 1000; // 3 minutes

export const LoginModalContent = () => {
  const { isOpen, onClose, isLoading, setIsLoading } = useLoginModalContext();
  const { setUserData, getNetwork, getLoginOptions, getDAppOrigin } = useEmbedApp();

  const color = useColor();

  const onLoginClick = async (loginType: TypeOfLogin) => {
    const eventDetails = `${getNetwork()}_${loginType}`;
    setIsLoading(true);
    getLogger().trackEvent?.("login_button_click", {
      details: eventDetails,
      dAppOrigin: getDAppOrigin(),
    });
    try {
      const { secretKey, id, name, email, imageUrl } = await withTimeout(
        async () => Auth.forIDP(loginType).getCredentials(),
        LOGIN_TIMEOUT
      );
      const signer = new InMemorySigner(secretKey);
      const { pk, pkh } = { pk: await signer.publicKey(), pkh: await signer.publicKeyHash() };

      const userData = {
        pk,
        pkh,
        typeOfLogin: loginType,
        id,
        ...(name !== undefined ? { name } : {}),
        ...(email !== undefined ? { emailAddress: email } : {}),
        ...(imageUrl !== undefined ? { imageUrl } : {}),
      };
      setUserData(userData);
      getLogger().trackEvent?.("successful_login", {
        details: eventDetails,
        dAppOrigin: getDAppOrigin(),
      });
      sendResponse({
        ...userData,
        type: "login_response",
      });
    } catch (error) {
      sendLoginErrorResponse(getErrorContext(error).description);
    } finally {
      setIsLoading(false);
      onClose();
    }
  };

  const launchSingleOption = useEffectEvent(() => {
    const options = getLoginOptions();
    const [onlyOption] = options;
    if (!isLoading && options.length === 1 && onlyOption !== undefined) {
      void onLoginClick(onlyOption);
    }
  });
  useEffect(() => {
    if (isOpen) {
      launchSingleOption();
    }
  }, [isOpen]);

  return (
    <VStack spacing="0">
      <Box marginBottom="10px">
        <MaroniLogoIcon />
      </Box>
      <Heading marginBottom="30px" fontSize="16px" lineHeight="22px">
        Continue With
      </Heading>
      <Box position="relative" width="100%">
        <VStack width="100%" spacing="10px">
          {getLoginOptions().map(loginType => (
            <LoginButtonComponent
              key={loginType}
              loginType={loginType}
              onClick={() => {
                void onLoginClick(loginType);
              }}
            />
          ))}
        </VStack>
      </Box>

      <Center marginTop="30px">
        <Text marginRight="10px" color={color("500")} fontSize="xs" lineHeight="14px">
          Powered by
        </Text>
        <TezosLogoIcon />
      </Center>
    </VStack>
  );
};

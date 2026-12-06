import { Button, Center, Divider, Flex, Heading, Spinner, Text } from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { type PropsWithChildren, Suspense, lazy } from "react";

import { OnboardWithFacebookButton } from "./OnboardWithFacebookButton";
import { OnboardWithGoogleButton } from "./OnboardWithGoogleButton";
import { OnboardWithRedditButton } from "./OnboardWithRedditButton";
import { OnboardWithTwitterButton } from "./OnboardWithTwitterButton";
import { useColor } from "../../../styles/useColor";
import { trackAccountEvent, trackOnboardingEvent } from "../../../utils/analytics";
import hj from "../../../utils/hotjar";
import { AccountTileWrapper } from "../../AccountTile/AccountTileWrapper";
import { useIsAccountVerified } from "../VerificationFlow";

const ImportWallet = lazy(() =>
  import("../ImportWallet").then(m => ({ default: m.ImportWallet }))
);
const SetupPassword = lazy(() =>
  import("../SetupPassword").then(m => ({ default: m.SetupPassword }))
);
const NameAccountModal = lazy(() =>
  import("../../NameAccountModal").then(m => ({ default: m.NameAccountModal }))
);

const ModalSuspenseFallback = (
  <Center padding="48px">
    <Spinner />
  </Center>
);

export const OnboardOptions = ({ children }: PropsWithChildren) => {
  const color = useColor();
  const { openWith } = useDynamicModalContext();
  const isAccountVerified = useIsAccountVerified();

  hj.stateChange("onboardOptions");

  const handleCreateNewWallet = () => {
    if (isAccountVerified) {
      const handleNameAccount = () => {
        trackAccountEvent("set_account_name");

        return openWith(
          <Suspense fallback={ModalSuspenseFallback}>
            <SetupPassword mode="add_account" />
          </Suspense>
        );
      };

      return openWith(
        <Suspense fallback={ModalSuspenseFallback}>
          <NameAccountModal
            buttonLabel="Continue"
            onSubmit={handleNameAccount}
            subtitle={"Name your account or edit your\n account name later."}
            title="Create Account"
            withAdvancedSettings
          />
        </Suspense>
      );
    } else {
      return openWith(
        <Suspense fallback={ModalSuspenseFallback}>
          <SetupPassword mode="new_mnemonic" />
        </Suspense>
      );
    }
  };

  return (
    <Flex alignItems="center" flexDirection="column" width="full">
      <Heading color={color("900")} size="lg">
        Continue with:
      </Heading>

      <Center flexDirection="column" gap="36px" width="full" height="full">
        <Flex gap={{ base: "24px", md: "30px" }} marginTop="30px" color={color("white", "black")}>
          <AccountTileWrapper size="md">
            <OnboardWithGoogleButton />
          </AccountTileWrapper>

          <AccountTileWrapper size="md">
            <OnboardWithFacebookButton />
          </AccountTileWrapper>

          <AccountTileWrapper size="md">
            <OnboardWithTwitterButton />
          </AccountTileWrapper>

          <AccountTileWrapper size="md">
            <OnboardWithRedditButton />
          </AccountTileWrapper>
        </Flex>

        <Center gap="4px" width="full">
          <Divider width="full" />
          <Text color={color("500")} size="lg">
            or
          </Text>
          <Divider width="full" />
        </Center>

        <Flex flexDirection="column" gap="12px" width="full">
          <Button
            width="full"
            onClick={() => {
              trackOnboardingEvent("create_new_wallet");
              return handleCreateNewWallet();
            }}
            size="lg"
            variant="primary"
          >
            Create a new wallet
          </Button>
          <Button
            width="full"
            onClick={() => {
              trackOnboardingEvent("use_existing_wallet");
              return openWith(
                <Suspense fallback={ModalSuspenseFallback}>
                  <ImportWallet />
                </Suspense>,
                {
                  size: "xl",
                }
              );
            }}
            size="lg"
            variant="secondary"
          >
            I already have a wallet
          </Button>
        </Flex>

        {children}
      </Center>
    </Flex>
  );
};

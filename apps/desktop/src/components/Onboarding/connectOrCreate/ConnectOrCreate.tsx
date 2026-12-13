import { type IDP } from "@maroni/social-auth";
import { Button, Divider, Flex, Text, VStack } from "@maroni/components/ui";

import { OnboardWithFacebookButton } from "./OnboardWithFacebookButton";
import { OnboardWithGoogleButton } from "./OnboardWithGoogleButton";
import { OnboardWithRedditButton } from "./OnboardWithRedditButton";
import { OnboardWithTwitterButton } from "./OnboardWithTwitterButton";
import { WalletPlusIcon } from "../../../assets/icons";
import { IS_DEV } from "../../../env";
import colors from "../../../style/colors";
import { needsWalletPassword } from "../../../vault/onboarding";
import { ModalContentWrapper } from "../ModalContentWrapper";
import { type OnboardingStep } from "../OnboardingStep";

export const ConnectOrCreate = ({
  goToStep,
  closeModal,
}: {
  goToStep: (step: OnboardingStep) => void;
  closeModal: () => void;
}) => {
  // Every wallet opens with a password: a path that asks for none chooses it first.
  const choosePasswordFor = (idp: IDP) =>
    goToStep({ type: "choosePassword", next: { type: "social", idp } });
  return (
    <ModalContentWrapper icon=<WalletPlusIcon /> title="Connect or Create Account">
      <VStack width="100%" spacing="16px">
        <Button width="100%" onClick={_ => goToStep({ type: "notice" })} size="lg">
          Create a new Account
        </Button>
        <Button
          width="100%"
          onClick={_ => goToStep({ type: "connectOptions" })}
          size="lg"
          variant="tertiary"
        >
          I already have a wallet
        </Button>
        {IS_DEV && (
          <Button
            width="100%"
            onClick={_ =>
              goToStep(
                needsWalletPassword()
                  ? { type: "choosePassword", next: { type: "fakeAccount" } }
                  : { type: "fakeAccount" }
              )
            }
            size="lg"
            variant="tertiary"
          >
            Add a Fake Account
          </Button>
        )}
        <Flex width="100%" paddingTop="14px" paddingBottom="6px">
          <Divider marginTop="11px" />
          <Text
            minWidth="160px"
            color={colors.gray[400]}
            textAlign="center"
            noOfLines={1}
            size="sm"
          >
            Continue with social
          </Text>
          <Divider marginTop="11px" />
        </Flex>
        <Flex gap="12px">
          <OnboardWithGoogleButton onAuth={closeModal} onPasswordNeeded={choosePasswordFor} />
          <OnboardWithFacebookButton onAuth={closeModal} onPasswordNeeded={choosePasswordFor} />
          <OnboardWithTwitterButton onAuth={closeModal} onPasswordNeeded={choosePasswordFor} />
          {/* <OnboardWithEmailButton onAuth={closeModal} onPasswordNeeded={choosePasswordFor} /> */}
          <OnboardWithRedditButton onAuth={closeModal} onPasswordNeeded={choosePasswordFor} />
        </Flex>
      </VStack>
    </ModalContentWrapper>
  );
};

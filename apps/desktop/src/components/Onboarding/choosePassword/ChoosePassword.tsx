import { type IDP } from "@maroni/social-auth";

import { useOnboardWithSocial } from "../connectOrCreate/useOnboardWithSocial";
import { MasterPassword } from "../masterPassword/MasterPassword";
import { type NewPasswordCopy } from "../masterPassword/password/EnterAndConfirmPassword";
import { type ChoosePasswordStep, type OnboardingStep } from "../OnboardingStep";

/** What the step says (plan 4, section 5). */
export const CHOOSE_PASSWORD_COPY: NewPasswordCopy = {
  title: "Choose a Password",
  subtitle:
    "Maroni asks for this password each time it opens. Your Ledger or social account still signs on the device or with a sign-in.",
  placeholder: "Enter a password",
};

// After the password, the social sign-in starts at once: the person already chose it.
const ThenSocialSignIn = ({ idp, closeModal }: { idp: IDP; closeModal: () => void }) => {
  const { onboard } = useOnboardWithSocial(idp, closeModal);
  return <MasterPassword newPasswordCopy={CHOOSE_PASSWORD_COPY} onVerify={onboard} />;
};

/**
 * The password of a new wallet that starts with a Ledger or social account, or a fake one in
 * development. `MasterPassword` makes the wallet's key with it (vault.create); the account the
 * step leads to then starts storing the wallet.
 */
export const ChoosePassword = ({
  next,
  goToStep,
  closeModal,
}: {
  next: ChoosePasswordStep["next"];
  goToStep: (step: OnboardingStep) => void;
  closeModal: () => void;
}) => {
  if (next.type === "social") {
    return <ThenSocialSignIn closeModal={closeModal} idp={next.idp} />;
  }
  return (
    <MasterPassword
      newPasswordCopy={CHOOSE_PASSWORD_COPY}
      onVerify={() =>
        goToStep(
          next.type === "ledger"
            ? { type: "nameAccount", account: { type: "ledger" } }
            : { type: "fakeAccount" }
        )
      }
    />
  );
};

import { FormFieldError, FormSubmitButton, useAppForm } from "@maroni/components";
import { FormLabel } from "@maroni/components/ui";
import { isEncryptedSecretKeyPrefix, useAsyncActionHandler } from "@maroni/state";
import { decryptSecretKey } from "@maroni/tezos";
import { useState } from "react";

import { KeyIcon } from "../../../assets/icons";
import { FormFieldControl, FormTextarea, validateRequired } from "../../FormFields";
import { PasswordInput, validatePassword } from "../../PasswordInput";
import { ModalContentWrapper } from "../ModalContentWrapper";
import { type OnboardingStep } from "../OnboardingStep";

const validateSecretKey = validateRequired("Secret key is required");

export const RestoreSecretKey = ({ goToStep }: { goToStep: (step: OnboardingStep) => void }) => {
  const [isEncrypted, setIsEncrypted] = useState(false);
  const { handleAsyncAction } = useAsyncActionHandler();

  const onSubmit = async ({
    secretKey: rawSecretKey,
    password,
  }: {
    secretKey: string;
    password: string;
  }) =>
    handleAsyncAction(async () => {
      const unencryptedSecretKey = await decryptSecretKey(rawSecretKey.trim(), password);
      goToStep({
        type: "nameAccount",
        account: { type: "secret_key", secretKey: unencryptedSecretKey },
      });
    });

  const form = useAppForm({
    defaultValues: { secretKey: "", password: "" },
    onSubmit: async ({ value }) => {
      await onSubmit(value);
    },
  });

  const validateEncryptedPassword = ({ value }: { value: string }): string | undefined => {
    if (!isEncryptedSecretKeyPrefix(form.getFieldValue("secretKey").trim())) {
      return undefined;
    }
    return validatePassword(value);
  };

  return (
    <ModalContentWrapper icon=<KeyIcon width="24px" height="24px" /> title="Insert Secret Key">
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          style={{ width: "100%" }}
        >
          <form.AppField
            name="secretKey"
            validators={{
              onMount: validateSecretKey,
              onChange: validateSecretKey,
            }}
          >
            {() => (
              <FormFieldControl>
                <FormLabel>Secret Key</FormLabel>
                <FormTextarea
                  data-maroni-control="Secret key"
                  data-maroni-private
                  minHeight="130px"
                  data-testid="secret-key"
                  // taken from https://github.com/ecadlabs/taquito/blob/master/packages/taquito-signer/src/taquito-signer.ts#L95
                  onValueChange={val => setIsEncrypted(isEncryptedSecretKeyPrefix(val.trim()))}
                  placeholder="Your secret key (edsk, spsk, p2sk, BLsk, mdsk...)"
                />
                <FormFieldError />
              </FormFieldControl>
            )}
          </form.AppField>

          {isEncrypted && (
            <form.AppField
              name="password"
              validators={{
                onChangeListenTo: ["secretKey"],
                onMount: validateEncryptedPassword,
                onChange: validateEncryptedPassword,
              }}
            >
              {() => (
                <FormFieldControl marginTop="20px">
                  <PasswordInput data-testid="password" />
                  <FormFieldError />
                </FormFieldControl>
              )}
            </form.AppField>
          )}

          <FormSubmitButton
            width="100%"
            marginTop="32px"
            data-testid="restore-continue-button"
            size="lg"
          >
            Continue
          </FormSubmitButton>
        </form>
      </form.AppForm>
    </ModalContentWrapper>
  );
};

import {
  Button,
  Flex,
  FormControl,
  FormErrorMessage,
  FormLabel,
  Textarea,
} from "@maroni/components/ui";
import { useDynamicModalContext, useMultiForm } from "@maroni/components";
import { isEncryptedSecretKeyPrefix, useAsyncActionHandler } from "@maroni/state";
import { decryptSecretKey } from "@maroni/tezos";
import { useState } from "react";
import { FormProvider } from "react-hook-form";

import { trackOnboardingEvent } from "../../../utils/analytics";
import { PasswordInput } from "../../PasswordInput";
import { SetupPassword } from "../SetupPassword";

type FormValues = { secretKey: string; secretKeyPassword: string };

const removeWhitespace = (value: string) => value.replace(/\s+/g, "");

export const SecretKeyTab = () => {
  const { handleAsyncAction } = useAsyncActionHandler();
  const form = useMultiForm<FormValues>({
    mode: "onBlur",
    defaultValues: { secretKey: "", secretKeyPassword: "" },
  });
  const [isEncrypted, setIsEncrypted] = useState(
    isEncryptedSecretKeyPrefix(form.watch("secretKey"))
  );
  const { openWith } = useDynamicModalContext();

  const {
    formState: { errors, isValid },
    handleSubmit,
    register,
  } = form;

  const onSubmit = ({ secretKey, secretKeyPassword }: FormValues) =>
    handleAsyncAction(async () => {
      trackOnboardingEvent("proceed_with_secret_key");

      // validate secret key
      await decryptSecretKey(secretKey, secretKeyPassword);
      return openWith(<SetupPassword mode="secret_key" />);
    });

  return (
    <FormProvider {...form}>
      <form onSubmit={handleSubmit(onSubmit)}>
        <Flex flexDirection="column" gap="24px">
          <FormControl isInvalid={!!form.formState.errors.secretKey}>
            <FormLabel>Secret key</FormLabel>
            <Textarea
              data-maroni-control="Secret key"
              data-maroni-private
              minHeight="120px"
              fontSize="18px"
              {...register("secretKey", {
                required: "Secret key is required",
                // Keys copied by hand are often written in groups or across lines.
                setValueAs: (value: string) => removeWhitespace(value),
                onChange: event =>
                  setIsEncrypted(isEncryptedSecretKeyPrefix(removeWhitespace(event.target.value))),
              })}
              _focusVisible={{
                outline: "none",
                borderColor: "gray.400",
                boxShadow: "none",
              }}
              placeholder="Paste secret key (edsk, spsk, p2sk, BLsk, mdsk...)"
            />
            {errors.secretKey && <FormErrorMessage>{errors.secretKey.message}</FormErrorMessage>}
          </FormControl>

          {isEncrypted && <PasswordInput inputName="secretKeyPassword" />}

          <Button width="full" isDisabled={!isValid} type="submit" variant="primary">
            Next
          </Button>
        </Flex>
      </form>
    </FormProvider>
  );
};

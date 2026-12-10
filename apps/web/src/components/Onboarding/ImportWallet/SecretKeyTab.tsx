import { Flex, FormLabel, Textarea } from "@maroni/components/ui";
import {
  type AnyFieldApi,
  FormSubmitButton,
  useAppForm,
  useDynamicModalContext,
  useFormSelector,
  useMultiFormStore,
} from "@maroni/components";
import { isEncryptedSecretKeyPrefix, useAsyncActionHandler } from "@maroni/state";
import { decryptSecretKey } from "@maroni/tezos";

import { trackOnboardingEvent } from "../../../utils/analytics";
import { FormFieldControl } from "../../form/FormFieldControl";
import { PasswordInput } from "../../PasswordInput";
import { SetupPassword } from "../SetupPassword";

type FormValues = { secretKey: string; secretKeyPassword: string };

// Keys copied by hand are often written in groups or across lines.
const removeWhitespace = (value: string) => value.replace(/\s+/g, "");

const SecretKeyField = ({ field }: { field: AnyFieldApi }) => {
  const raw = useFormSelector(field.store, state => state.value);
  const value = typeof raw === "string" ? raw : "";

  return (
    <FormFieldControl name="secretKey">
      <FormLabel>Secret key</FormLabel>
      <Textarea
        data-maroni-control="Secret key"
        data-maroni-private
        minHeight="120px"
        fontSize="18px"
        name={field.name}
        onBlur={field.handleBlur}
        onChange={event => field.handleChange(removeWhitespace(event.target.value))}
        value={value}
        _focusVisible={{
          outline: "none",
          borderColor: "gray.400",
          boxShadow: "none",
        }}
        placeholder="Paste secret key (edsk, spsk, p2sk, BLsk, mdsk...)"
      />
    </FormFieldControl>
  );
};

const validateSecretKey = ({ value }: { value: string }) =>
  value.length > 0 ? undefined : "Secret key is required";

export const SecretKeyTab = () => {
  const { handleAsyncAction } = useAsyncActionHandler();
  const { openWith } = useDynamicModalContext();
  const draft = useMultiFormStore();

  const form = useAppForm({
    defaultValues: draft.mergeDefaults<FormValues>({
      secretKey: "",
      secretKeyPassword: "",
    }),
    onSubmit: async ({ value }) => {
      draft.commit(value);
      await handleAsyncAction(async () => {
        trackOnboardingEvent("proceed_with_secret_key");

        // validate secret key
        await decryptSecretKey(value.secretKey, value.secretKeyPassword);
        return openWith(<SetupPassword mode="secret_key" />);
      });
    },
  });

  const isEncrypted = useFormSelector(form.store, state =>
    isEncryptedSecretKeyPrefix(state.values.secretKey.trim())
  );

  return (
    <form.AppForm>
      <form
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <Flex flexDirection="column" gap="24px">
          <form.Field
            name="secretKey"
            validators={{
              onMount: validateSecretKey,
              onChange: validateSecretKey,
            }}
          >
            {field => <SecretKeyField field={field} />}
          </form.Field>

          {isEncrypted && <PasswordInput inputName="secretKeyPassword" />}

          <FormSubmitButton width="full" variant="primary">
            Next
          </FormSubmitButton>
        </Flex>
      </form>
    </form.AppForm>
  );
};

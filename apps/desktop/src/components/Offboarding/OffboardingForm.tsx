import { FormSubmitButton, useAppForm, useFieldContext, useFormSelector } from "@maroni/components";
import {
  Box,
  Checkbox,
  Divider,
  Heading,
  ModalBody,
  ModalCloseButton,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { useAsyncActionHandler } from "@maroni/state";
import { useState } from "react";

import { IncompleteWipe } from "./IncompleteWipe";
import { offboard } from "./offboard";
import { WarningIcon } from "../../assets/icons";
import colors from "../../style/colors";
import { persistor } from "../../utils/persistor";
import { FieldErrorMessage, FormFieldControl, FormTextInput } from "../FormFields";

const CONFIRMATION_CODE = "wasabi";

const validateCheck = ({ value }: { value: boolean }): string | undefined =>
  value ? undefined : "Confirmation is required";

const validateConfirmationCode = ({ value }: { value: string }): string | undefined => {
  if (value.length === 0) {
    return "Confirmation is required";
  }
  if (value !== CONFIRMATION_CODE) {
    return "Confirmation code does not match";
  }
  return undefined;
};

const WarningCheckbox = () => {
  const field = useFieldContext<boolean>();
  const isChecked = useFormSelector(field.store, state => Boolean(state.value));

  return (
    <Checkbox
      isChecked={isChecked}
      name={field.name}
      onBlur={() => field.handleBlur()}
      onChange={event => field.handleChange(event.target.checked)}
    >
      <Text marginLeft="8px" fontWeight="bold">
        I have read the warning and I am certain I want to remove my private keys locally. I also
        made sure to keep my recovery phrase.
      </Text>
    </Checkbox>
  );
};

/**
 * The off-boarding dialog's content. `onStart` is called as off-boarding starts, so that the
 * dialog's frame stops closing: from then on the page only ends in its reload. When the main
 * process cannot clear everything, the form gives way to IncompleteWipe, which waits for the
 * person's choice before the reload.
 */
export const OffboardingForm = ({ onStart }: { onStart?: () => void }) => {
  // An unexpected error shows as the app's error toast; the page reloads all the same.
  const { handleAsyncAction } = useAsyncActionHandler();
  const [isStarted, setIsStarted] = useState(false);
  const [finishIncomplete, setFinishIncomplete] = useState<(() => void) | null>(null);
  const form = useAppForm({
    defaultValues: {
      check: false,
      confirmationCode: "",
    },
    onSubmit: async ({ value }) => {
      if (!value.check || value.confirmationCode !== CONFIRMATION_CODE) {
        return;
      }
      setIsStarted(true);
      onStart?.();
      await handleAsyncAction(() =>
        offboard(
          persistor,
          () =>
            new Promise<void>(resolve => {
              setFinishIncomplete(() => resolve);
            })
        )
      );
    },
  });

  if (finishIncomplete !== null) {
    return <IncompleteWipe onFinish={finishIncomplete} />;
  }

  return (
    <form.AppForm>
      <form
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        {!isStarted && <ModalCloseButton />}

        <ModalHeader marginBottom="10px" textAlign="center">
          <Box>
            <WarningIcon width="40px" height="40px" marginBottom="20px" />
            <Heading>Off-board Wallet</Heading>
          </Box>
        </ModalHeader>
        <Box>
          <Text
            marginBottom="8px"
            color={colors.gray[400]}
            fontWeight="bold"
            textAlign="center"
            size="sm"
          >
            This removes your accounts, contacts, settings and cached data from this computer.
          </Text>
          <Text color={colors.gray[400]} textAlign="center" size="sm">
            Please enter « {CONFIRMATION_CODE} » to confirm. The accounts are still available to be
            imported in the future; in order to regain access to your accounts, please make sure
            that you keep the recovery phrase.
          </Text>
          <ModalBody>
            <Divider borderColor={colors.gray[700]} marginY="20px" />
            <form.AppField
              name="check"
              validators={{
                onMount: validateCheck,
                onChange: validateCheck,
              }}
            >
              {() => (
                <FormFieldControl>
                  <WarningCheckbox />
                </FormFieldControl>
              )}
            </form.AppField>
            <Divider borderColor={colors.gray[700]} marginY="20px" />
            <form.AppField
              name="confirmationCode"
              validators={{
                onMount: validateConfirmationCode,
                onChange: validateConfirmationCode,
              }}
            >
              {() => (
                <FormFieldControl paddingY={5}>
                  <FormTextInput placeholder="Enter code word to confirm" type="text" />
                  <FieldErrorMessage />
                </FormFieldControl>
              )}
            </form.AppField>
          </ModalBody>
        </Box>

        <ModalFooter padding={0}>
          <FormSubmitButton width="100%" marginBottom="8px" size="lg" variant="warning">
            Confirm
          </FormSubmitButton>
        </ModalFooter>
      </form>
    </form.AppForm>
  );
};

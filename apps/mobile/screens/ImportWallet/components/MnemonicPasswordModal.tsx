import { type Curves } from "@taquito/signer";
import { defaultDerivationPathTemplate } from "@maroni/tezos";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { useAppForm } from "../../../components/form";
import { ModalCloseButton } from "../../../components/ModalCloseButton";
import { useModal } from "../../../providers/ModalProvider";
import { colors, fontSizes, fontWeights, radii, spacing } from "../../../theme";
import { PrimaryButton, PrimaryButtonLabel } from "../../Onboarding/onboardingStyles";
import {
  type SetupPasswordFormValues,
  useGetSetupPasswordSubmitHandler,
} from "../useGetSetupPasswordSubmitHandler";

type MnemonicPasswordModalProps = {
  mnemonic: { val: string }[];
};

const ONBOARDING_MODE = "mnemonic";

const validatePassword = ({ value }: { value: string }): string | undefined =>
  value.length === 0 ? "Password is required" : undefined;

export const MnemonicPasswordModal = ({ mnemonic }: MnemonicPasswordModalProps) => {
  const { hideModal } = useModal();
  const { onSubmit, isLoading } = useGetSetupPasswordSubmitHandler(ONBOARDING_MODE);

  const handleSuccessSubmit = async (formValues: SetupPasswordFormValues) => {
    await onSubmit(formValues, { mnemonic });
    hideModal();
  };

  const form = useAppForm({
    defaultValues: {
      password: "",
      derivationPath: defaultDerivationPathTemplate,
      curve: "ed25519" as Curves,
    },
    onSubmit: async ({ value }) => {
      await handleSuccessSubmit(value);
    },
  });

  return (
    <form.AppForm>
      <View style={styles.container}>
        <ModalCloseButton />
        <Text style={styles.heading}>Enter Password</Text>
        <Text style={styles.subtitle}>
          Enter the password you used to backup your recovery phrase to the cloud.
        </Text>
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Password</Text>
          <form.AppField
            name="password"
            validators={{
              onMount: validatePassword,
              onChange: validatePassword,
            }}
          >
            {field => (
              <>
                <field.FormTextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="Your password"
                  secureTextEntry
                  style={styles.input}
                />
                <field.FormFieldError testID="amount-error" />
              </>
            )}
          </form.AppField>
        </View>
        <PrimaryButton onPress={() => void form.handleSubmit()}>
          <View style={styles.buttonContent}>
            {isLoading && <ActivityIndicator color={colors.white} size="small" />}
            <PrimaryButtonLabel>Import</PrimaryButtonLabel>
          </View>
        </PrimaryButton>
      </View>
    </form.AppForm>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  heading: {
    fontSize: fontSizes.xxl,
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: fontSizes.sm,
  },
  fieldGroup: {
    gap: spacing.sm,
  },
  label: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: fontSizes.md,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  buttonContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
});

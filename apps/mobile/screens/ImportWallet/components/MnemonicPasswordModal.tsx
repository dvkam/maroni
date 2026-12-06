import { type Curves } from "@taquito/signer";
import { defaultDerivationPathTemplate } from "@maroni/tezos";
import { Controller, useForm } from "react-hook-form";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";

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

export const MnemonicPasswordModal = ({ mnemonic }: MnemonicPasswordModalProps) => {
  const { hideModal } = useModal();

  const form = useForm<{
    password: string;
    derivationPath: string;
    curve: Curves;
  }>({
    mode: "onBlur",
    defaultValues: {
      password: "",
      derivationPath: defaultDerivationPathTemplate,
      curve: "ed25519",
    },
  });

  const { onSubmit, isLoading } = useGetSetupPasswordSubmitHandler(ONBOARDING_MODE);

  const handleSuccessSubmit = async (formValues: SetupPasswordFormValues) => {
    await onSubmit(formValues, { mnemonic });
    hideModal();
  };

  return (
    <View style={styles.container}>
      <ModalCloseButton />
      <Text style={styles.heading}>Enter Password</Text>
      <Text style={styles.subtitle}>
        Enter the password you used to backup your recovery phrase to the cloud.
      </Text>
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Password</Text>
        <Controller
          control={form.control}
          name="password"
          render={({ field }) => (
            <TextInput
              ref={field.ref}
              autoCapitalize="none"
              onBlur={field.onBlur}
              onChangeText={field.onChange}
              placeholder="Your password"
              secureTextEntry
              style={styles.input}
              value={field.value}
            />
          )}
          rules={{
            required: "Password is required",
          }}
        />
        {form.formState.errors.password && (
          <Text style={styles.errorText} testID="amount-error">
            {form.formState.errors.password.message}
          </Text>
        )}
      </View>
      <PrimaryButton onPress={() => void form.handleSubmit(handleSuccessSubmit)()}>
        <View style={styles.buttonContent}>
          {isLoading && <ActivityIndicator color={colors.white} size="small" />}
          <PrimaryButtonLabel>Import</PrimaryButtonLabel>
        </View>
      </PrimaryButton>
    </View>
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
  errorText: {
    fontSize: fontSizes.xs,
    color: colors.danger,
  },
  buttonContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
});

import { type TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";
import {
  type ImplicitAccount,
  type LedgerAccount,
  type MnemonicAccount,
  type SecretKeyAccount,
  type SocialAccount,
} from "@maroni/core";
import {
  useAsyncActionHandler,
  useGetProtocolSettings,
  useGetSecretKey,
  useSelectedNetwork,
} from "@maroni/state";
import { type Network, getPublicKeyPairFromSk, isTz5Address, makeToolkit } from "@maroni/tezos";
import { CustomError, useCustomToast } from "@maroni/utils";
import { Controller, FormProvider, useForm, useFormContext } from "react-hook-form";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { forIDP } from "../../services/auth";
import { colors, fontSizes, fontWeights, radii, spacing } from "../../theme";

export const SignButton = ({
  signer,
  onSubmit,
  isLoading: externalIsLoading,
  isDisabled,
  isOffChainSign = false,
  text = "Confirm Transaction",
  network: preferredNetwork,
}: {
  onSubmit: (tezosToolkit: TezosToolkit) => Promise<BatchWalletOperation | void>;
  signer: ImplicitAccount;
  isLoading?: boolean;
  isDisabled?: boolean;
  isOffChainSign?: boolean;
  text?: string; // TODO: after FillStep migration change to the header value from SignPage
  network?: Network;
}) => {
  const form = useForm<{ password: string }>({ mode: "onBlur", defaultValues: { password: "" } });
  const {
    handleSubmit,
    formState: { errors, isValid: isPasswordValid },
  } = form;
  let network = useSelectedNetwork();
  if (preferredNetwork) {
    network = preferredNetwork;
  }
  const { tz5AccountEnable } = useGetProtocolSettings(network);
  const isTz5BroadcastDisabled =
    !isOffChainSign && isTz5Address(signer.address.pkh) && !tz5AccountEnable;

  const {
    formState: { isValid: isOuterFormValid },
  } = useFormContext();

  const isButtonDisabled =
    isDisabled || isTz5BroadcastDisabled || !isPasswordValid || !isOuterFormValid;

  const getSecretKey = useGetSecretKey();
  const toast = useCustomToast();
  const { isLoading: internalIsLoading, handleAsyncAction } = useAsyncActionHandler();
  const isLoading = internalIsLoading || externalIsLoading;

  const onMnemonicSign = async ({ password }: { password: string }) =>
    handleAsyncAction(async () => {
      const secretKey = await getSecretKey(signer as MnemonicAccount, password);
      return onSubmit(await makeToolkit({ type: "mnemonic", secretKey, network }));
    });

  const onSecretKeySign = async ({ password }: { password: string }) =>
    handleAsyncAction(async () => {
      const secretKey = await getSecretKey(signer as SecretKeyAccount, password);
      return onSubmit(await makeToolkit({ type: "secret_key", secretKey, network }));
    });

  const onSocialSign = async () =>
    handleAsyncAction(async () => {
      const { secretKey } = await forIDP((signer as SocialAccount).idp).getCredentials();
      const { pkh } = await getPublicKeyPairFromSk(secretKey);
      if (pkh !== signer.address.pkh) {
        throw new CustomError(
          "You signed in with a different account. Sign in with the one this wallet account belongs to."
        );
      }
      return onSubmit(await makeToolkit({ type: "social", secretKey, network }));
    });

  const onLedgerSign = async () =>
    handleAsyncAction(
      async () => {
        toast({
          id: "ledger-sign-toast",
          description: "Please approve the operation on your Ledger",
          status: "info",
          duration: 60000,
          isClosable: true,
        });
        return onSubmit(
          await makeToolkit({
            type: "ledger",
            account: signer as LedgerAccount,
            network,
          })
        );
      },
      (error: unknown) => ({
        description: `${error instanceof Error ? error.message : String(error)} Please connect your ledger, open Tezos app and try submitting transaction again`,
        status: "error",
      })
    ).finally(() => toast.close?.("ledger-sign-toast"));

  switch (signer.type) {
    case "secret_key":
    case "mnemonic": {
      const disabled = Boolean(isButtonDisabled || isLoading);
      return (
        <View style={styles.container}>
          <FormProvider {...form}>
            <View style={styles.stack}>
              {isTz5BroadcastDisabled && (
                <View style={styles.warningBox} testID="tz5-disabled-notice">
                  <Text style={styles.warningText}>
                    Post-quantum (tz5) accounts are not enabled on {network.name} yet. Switch to a
                    testnet with tz5 enabled to broadcast operations.
                  </Text>
                </View>
              )}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Password</Text>
                <Controller
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <TextInput
                      ref={field.ref}
                      onBlur={field.onBlur}
                      onChangeText={field.onChange}
                      secureTextEntry
                      style={styles.input}
                      testID="password"
                      value={field.value}
                    />
                  )}
                  rules={{ required: "Password is required" }}
                />
                {errors.password && <Text style={styles.errorText}>{errors.password.message}</Text>}
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={disabled}
                onPress={() =>
                  void handleSubmit(signer.type === "mnemonic" ? onMnemonicSign : onSecretKeySign)()
                }
                style={[styles.button, disabled && styles.buttonDisabled]}
              >
                {isLoading && <ActivityIndicator color={colors.white} size="small" />}
                <Text style={styles.buttonText}>{text}</Text>
              </TouchableOpacity>
            </View>
          </FormProvider>
        </View>
      );
    }
    case "social": {
      const disabled = Boolean(isDisabled || isLoading);
      return (
        <TouchableOpacity
          accessibilityRole="button"
          disabled={disabled}
          onPress={() => void onSocialSign()}
          style={[styles.button, disabled && styles.buttonDisabled]}
        >
          {isLoading && <ActivityIndicator color={colors.white} size="small" />}
          <Text style={styles.buttonText}>{text}</Text>
        </TouchableOpacity>
      );
    }
    case "ledger": {
      const disabled = Boolean(isDisabled || isLoading);
      return (
        <TouchableOpacity
          accessibilityRole="button"
          disabled={disabled}
          onPress={() => void onLedgerSign()}
          style={[styles.button, disabled && styles.buttonDisabled]}
        >
          {isLoading && <ActivityIndicator color={colors.white} size="small" />}
          <Text style={styles.buttonText}>{text}</Text>
        </TouchableOpacity>
      );
    }
  }
};

const styles = StyleSheet.create({
  container: {
    width: "100%",
  },
  stack: {
    alignItems: "flex-start",
    gap: spacing.lg,
    width: "100%",
  },
  fieldGroup: {
    width: "100%",
    gap: spacing.xs,
  },
  label: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.semibold,
    color: colors.textPrimary,
  },
  input: {
    width: "100%",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSizes.md,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  errorText: {
    fontSize: fontSizes.xs,
    color: colors.danger,
  },
  warningBox: {
    width: "100%",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceMuted,
  },
  warningText: {
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
  },
  button: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: colors.textOnPrimary,
    fontSize: fontSizes.md,
    fontWeight: fontWeights.semibold,
  },
});

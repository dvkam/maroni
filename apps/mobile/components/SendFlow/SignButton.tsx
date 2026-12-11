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
import { type Network, SignerMismatchError, isTz5Address, makeToolkit } from "@maroni/tezos";
import { useCustomToast } from "@maroni/utils";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useAppForm } from "../form";
import { forIDP } from "../../services/auth";
import { colors, fontSizes, fontWeights, radii, spacing } from "../../theme";

const validatePassword = ({ value }: { value: string }): string | undefined =>
  value.length === 0 ? "Password is required" : undefined;

// Operations are signed on the network they were estimated on, whichever is selected by then.
// A signed message is not sent to any network, so the selected one serves.
type SignButtonNetwork =
  | { isOffChainSign?: false; network: Network }
  | { isOffChainSign: true; network?: undefined };

type SignButtonProps = {
  onSubmit: (tezosToolkit: TezosToolkit) => Promise<BatchWalletOperation | void>;
  signer: ImplicitAccount;
  isLoading?: boolean;
  isDisabled?: boolean;
  isOuterFormValid?: boolean;
  text?: string; // TODO: after FillStep migration change to the header value from SignPage
} & SignButtonNetwork;

export const SignButton = ({
  signer,
  onSubmit,
  isLoading: externalIsLoading,
  isDisabled,
  isOuterFormValid = true,
  isOffChainSign = false,
  text = "Confirm Transaction",
  network: operationsNetwork,
}: SignButtonProps) => {
  const selectedNetwork = useSelectedNetwork();
  const network = operationsNetwork ?? selectedNetwork;
  const { tz5AccountEnable } = useGetProtocolSettings(network);
  const isTz5BroadcastDisabled =
    !isOffChainSign && isTz5Address(signer.address.pkh) && !tz5AccountEnable;

  const getSecretKey = useGetSecretKey();
  const toast = useCustomToast();
  const { isLoading: internalIsLoading, handleAsyncAction } = useAsyncActionHandler();
  const isLoading = internalIsLoading || externalIsLoading;

  const onMnemonicSign = async ({ password }: { password: string }) =>
    handleAsyncAction(async () => {
      const secretKey = await getSecretKey(signer as MnemonicAccount, password);
      return onSubmit(await makeToolkit({ type: "mnemonic", secretKey, network, account: signer }));
    });

  const onSecretKeySign = async ({ password }: { password: string }) =>
    handleAsyncAction(async () => {
      const secretKey = await getSecretKey(signer as SecretKeyAccount, password);
      return onSubmit(
        await makeToolkit({ type: "secret_key", secretKey, network, account: signer })
      );
    });

  const form = useAppForm({
    defaultValues: { password: "" },
    onSubmit: async ({ value }) => {
      if (signer.type === "mnemonic") {
        await onMnemonicSign(value);
      } else if (signer.type === "secret_key") {
        await onSecretKeySign(value);
      }
    },
  });

  const onSocialSign = async () =>
    handleAsyncAction(async () => {
      const { secretKey } = await forIDP((signer as SocialAccount).idp).getCredentials();
      // makeToolkit refuses a sign-in that is not the one this account belongs to.
      return onSubmit(await makeToolkit({ type: "social", secretKey, network, account: signer }));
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
      // A mismatch message already says which Ledger to connect; the generic hint would contradict it.
      (error: unknown) =>
        error instanceof SignerMismatchError
          ? {}
          : {
              description: `${error instanceof Error ? error.message : String(error)} Please connect your ledger, open Tezos app and try submitting transaction again`,
              status: "error",
            }
    ).finally(() => toast.close?.("ledger-sign-toast"));

  switch (signer.type) {
    case "secret_key":
    case "mnemonic": {
      return (
        <View style={styles.container}>
          <form.AppForm>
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
                        secureTextEntry
                        style={styles.input}
                        testID="password"
                      />
                      <field.FormFieldError />
                    </>
                  )}
                </form.AppField>
              </View>
              <form.Subscribe selector={state => [state.canSubmit, state.isSubmitting] as const}>
                {([canSubmit, isSubmitting]) => {
                  const disabled = Boolean(
                    isDisabled ||
                    isTz5BroadcastDisabled ||
                    !canSubmit ||
                    !isOuterFormValid ||
                    isLoading ||
                    isSubmitting
                  );
                  return (
                    <TouchableOpacity
                      accessibilityRole="button"
                      disabled={disabled}
                      onPress={() => void form.handleSubmit()}
                      style={[styles.button, disabled && styles.buttonDisabled]}
                    >
                      {(isLoading || isSubmitting) && (
                        <ActivityIndicator color={colors.white} size="small" />
                      )}
                      <Text style={styles.buttonText}>{text}</Text>
                    </TouchableOpacity>
                  );
                }}
              </form.Subscribe>
            </View>
          </form.AppForm>
        </View>
      );
    }
    case "social": {
      const disabled = Boolean(isDisabled || !isOuterFormValid || isLoading);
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
      const disabled = Boolean(isDisabled || !isOuterFormValid || isLoading);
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

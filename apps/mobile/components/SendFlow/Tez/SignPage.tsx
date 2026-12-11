import { type TezTransfer } from "@maroni/core";
import { prettyTezAmount } from "@maroni/tezos";
import { StyleSheet, Text, View } from "react-native";

import { colors, fontSizes, fontWeights, spacing } from "../../../theme";
import { ModalBackButton } from "../../ModalBackButton";
import { ModalCloseButton } from "../../ModalCloseButton";
import { SignButton } from "../SignButton";
import { type SignPageProps, useSignPageHelpers } from "../utils";

export const SignPage = (props: SignPageProps) => {
  const { fee, operations, estimationFailed, isLoading, form, signer, onSign } = useSignPageHelpers(
    props.operations
  );

  const { amount: mutezAmount, recipient } = operations.operations[0] as TezTransfer;

  return (
    <View>
      <ModalCloseButton />
      <ModalBackButton {...(props.goBack !== undefined ? { goBack: props.goBack } : {})} />
      <View style={styles.content}>
        <Text style={styles.heading}>Sign Transaction</Text>

        <View style={styles.details}>
          <View style={styles.section}>
            <Text style={styles.label}>Amount</Text>
            <Text style={styles.value}>{prettyTezAmount(mutezAmount)}</Text>
            <View style={styles.feeRow}>
              <Text style={styles.feeText}>Fee: {prettyTezAmount(fee)}</Text>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>From</Text>
            <Text style={styles.value}>{operations.sender.address.pkh}</Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>To</Text>
            <Text style={styles.value}>{recipient.pkh}</Text>
          </View>
        </View>

        <View style={styles.footer}>
          <form.Subscribe selector={state => state.canSubmit}>
            {canSubmit => (
              <SignButton
                isDisabled={estimationFailed}
                isLoading={isLoading}
                isOuterFormValid={canSubmit}
                network={operations.network}
                onSubmit={onSign}
                signer={signer}
              />
            )}
          </form.Subscribe>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    paddingTop: spacing.sheetTop,
    gap: spacing.lg,
  },
  heading: {
    fontSize: fontSizes.lg,
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
  },
  details: {
    gap: spacing.lg,
  },
  section: {
    gap: spacing.sm,
  },
  label: {
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
  },
  value: {
    color: colors.textPrimary,
  },
  feeRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: spacing.md,
  },
  feeText: {
    color: colors.textMuted,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: spacing.lg,
    gap: spacing.md,
  },
});

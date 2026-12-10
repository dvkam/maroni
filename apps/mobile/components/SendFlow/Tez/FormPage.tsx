import { type TezTransfer } from "@maroni/core";
import { useGetAccountBalance, useTezToDollar } from "@maroni/state";
import {
  type RawPkh,
  TEZ_DECIMALS,
  mutezToTez,
  parsePkh,
  prettyTezAmount,
  tezToMutez,
} from "@maroni/tezos";
import { StyleSheet, Text, View } from "react-native";

import { SignPage } from "./SignPage";
import { colors, fontSizes, fontWeights, radii, spacing } from "../../../theme";
import { useAppForm } from "../../form";
import { ModalCloseButton } from "../../ModalCloseButton";
import {
  useAddToBatchFormAction,
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
} from "../onSubmitFormActionHooks";
import {
  type FormPageProps,
  FormSubmitButton,
  formDefaultValues,
  makeValidateDecimals,
} from "../utils";

type FormValues = {
  sender: RawPkh;
  recipient: RawPkh;
  prettyAmount: string;
};

const validateTezDecimals = makeValidateDecimals(TEZ_DECIMALS);

const validateAmount = ({ value }: { value: string }): string | undefined => {
  if (value.length === 0) {
    return "Amount is required";
  }
  const result = validateTezDecimals(value);
  return result === true ? undefined : result;
};

const validateRecipient = ({ value }: { value: string }): string | undefined =>
  value.length === 0 ? "Recipient is required" : undefined;

const normalizeDecimal = (text: string): string => text.replace(/,/g, ".");

export const FormPage = ({ ...props }: FormPageProps<FormValues>) => {
  const getBalance = useGetAccountBalance();
  const tezToDollar = useTezToDollar();

  const getCurrentBalance = () => {
    if (props.sender?.address.pkh) {
      return getBalance(props.sender.address.pkh);
    }
    return undefined;
  };

  const getDollarBalance = () => {
    if (getCurrentBalance() === undefined) {
      return undefined;
    }

    const usdBalance = tezToDollar(mutezToTez(getCurrentBalance()!).toFixed());
    return usdBalance !== undefined && `$${usdBalance}`;
  };

  const openSignPage = useOpenSignPageFormAction({
    SignPage,
    FormPage,
    defaultFormPageProps: props,
    toOperation,
  });

  const addToBatch = useAddToBatchFormAction(toOperation);

  const {
    onFormSubmitActionHandlers: [onSingleSubmit],
    isLoading,
  } = useHandleOnSubmitFormActions([openSignPage, addToBatch]);

  const defaults: Partial<FormValues> = formDefaultValues(props);

  const form = useAppForm({
    defaultValues: {
      sender: defaults.sender ?? "",
      recipient: defaults.recipient ?? "",
      prettyAmount: defaults.prettyAmount ?? "",
    },
    onSubmit: async ({ value }) => {
      await onSingleSubmit(value);
    },
  });

  return (
    <form.AppForm>
      <View>
        <ModalCloseButton />
        <View style={styles.content}>
          <View style={styles.section} testID="available-balance">
            <Text style={styles.balanceLabel}>Available Balance</Text>
            <Text style={styles.bodyText}>
              {getCurrentBalance() !== undefined
                ? prettyTezAmount(getCurrentBalance()!)
                : "0.00 XTZ"}
            </Text>
            {getDollarBalance() && <Text style={styles.mutedText}>{getDollarBalance()}</Text>}
          </View>
          <View style={styles.section}>
            <Text style={styles.fieldLabel}>Amount</Text>
            <form.AppField
              name="prettyAmount"
              validators={{
                onMount: validateAmount,
                onChange: validateAmount,
              }}
            >
              {field => (
                <>
                  <field.FormTextInput
                    editable={!isLoading}
                    keyboardType="decimal-pad"
                    placeholder="0.000000"
                    style={styles.input}
                    transformText={normalizeDecimal}
                  />
                  <field.FormFieldError testID="amount-error" />
                </>
              )}
            </form.AppField>
          </View>
          <View style={styles.section}>
            <Text style={styles.fieldLabel}>To</Text>
            <form.AppField
              name="recipient"
              validators={{
                onMount: validateRecipient,
                onChange: validateRecipient,
              }}
            >
              {field => (
                <>
                  <field.FormTextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="tz1..."
                    style={styles.input}
                  />
                  <field.FormFieldError testID="recipient-error" />
                </>
              )}
            </form.AppField>
          </View>
          <View style={styles.footer}>
            <FormSubmitButton isLoading={isLoading} onPress={() => void form.handleSubmit()} />
          </View>
        </View>
      </View>
    </form.AppForm>
  );
};

const toOperation = (formValues: FormValues): TezTransfer => ({
  type: "tez",
  amount: tezToMutez(formValues.prettyAmount).toFixed(),
  recipient: parsePkh(formValues.recipient),
});

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    paddingTop: spacing.sheetTop,
    gap: spacing.md,
  },
  section: {
    gap: spacing.xs,
  },
  balanceLabel: {
    fontSize: fontSizes.lg,
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
  },
  fieldLabel: {
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.textPrimary,
  },
  bodyText: {
    fontSize: fontSizes.md,
    color: colors.textPrimary,
  },
  mutedText: {
    fontSize: fontSizes.sm,
    color: colors.textMuted,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSizes.md,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: spacing.lg,
  },
});

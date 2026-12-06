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
import { Controller, FormProvider, useForm } from "react-hook-form";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { SignPage } from "./SignPage";
import { colors, fontSizes, fontWeights, radii, spacing } from "../../../theme";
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

  const form = useForm<FormValues>({
    defaultValues: formDefaultValues(props),
    mode: "onBlur",
  });

  const {
    formState: { errors },
    handleSubmit,
  } = form;

  return (
    <FormProvider {...form}>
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
            <Controller
              control={form.control}
              name="prettyAmount"
              render={({ field }) => (
                <TextInput
                  ref={field.ref}
                  editable={!isLoading}
                  keyboardType="decimal-pad"
                  onBlur={field.onBlur}
                  onChangeText={text => field.onChange(text.replace(/,/g, "."))}
                  placeholder="0.000000"
                  style={styles.input}
                  value={field.value}
                />
              )}
              rules={{
                required: "Amount is required",
                validate: makeValidateDecimals(TEZ_DECIMALS),
              }}
            />
            {errors.prettyAmount && (
              <Text style={styles.errorText} testID="amount-error">
                {errors.prettyAmount.message}
              </Text>
            )}
          </View>
          <View style={styles.section}>
            <Text style={styles.fieldLabel}>To</Text>
            <Controller
              control={form.control}
              name="recipient"
              render={({ field }) => (
                <TextInput
                  ref={field.ref}
                  onBlur={field.onBlur}
                  onChangeText={field.onChange}
                  placeholder="tz1..."
                  style={styles.input}
                  value={field.value}
                />
              )}
              rules={{
                required: "Recipient is required",
              }}
            />
            {errors.recipient && (
              <Text style={styles.errorText} testID="recipient-error">
                {errors.recipient.message}
              </Text>
            )}
          </View>
          <View style={styles.footer}>
            <FormSubmitButton
              isLoading={isLoading}
              onPress={() => void handleSubmit(onSingleSubmit)()}
            />
          </View>
        </View>
      </View>
    </FormProvider>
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
  errorText: {
    fontSize: fontSizes.xs,
    color: colors.danger,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: spacing.lg,
  },
});

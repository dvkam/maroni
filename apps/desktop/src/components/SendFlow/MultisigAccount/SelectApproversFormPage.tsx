import { FormSubmitButton, useAppForm, useFormSelector } from "@maroni/components";
import {
  Button,
  FormLabel,
  IconButton,
  InputGroup,
  ModalBody,
  ModalContent,
  ModalFooter,
  Text,
} from "@maroni/components/ui";
import { type ImplicitAccount } from "@maroni/core";
import { contract, makeStorageJSON } from "@maroni/multisig";
import { isValidImplicitPkh, parsePkh } from "@maroni/tezos";
import ordinal from "ordinal";
import { useRef, useState } from "react";

import { type FormValues } from "./FormValues";
import { SignTransactionFormPage } from "./SignTransactionFormPage";
import { TrashIcon } from "../../../assets/icons";
import colors from "../../../style/colors";
import { OwnedImplicitAccountsAutocomplete } from "../../AddressAutocomplete";
import { FieldErrorMessage, FormFieldControl, FormNumberInput } from "../../FormFields";
import { ModalBackButton } from "../../ModalBackButton";
import { FormPageHeader } from "../FormPageHeader";
import {
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
} from "../onSubmitFormActionHooks";
import { type FormPageProps, formDefaultValues } from "../utils";

const toOperation = (formValues: FormValues) => ({
  type: "contract_origination" as const,
  sender: parsePkh(formValues.sender),
  code: contract,
  storage: makeStorageJSON(
    formValues.sender,
    formValues.signers.map(s => s.val),
    String(formValues.threshold)
  ),
});

export const SelectApproversFormPage = (
  props: FormPageProps<FormValues> & { sender: ImplicitAccount; goBack: () => void }
) => {
  const { goBack, sender, ...formValues } = props;
  const defaults: Partial<FormValues> = formDefaultValues(formValues);

  const form = useAppForm({
    defaultValues: {
      name: "",
      sender: sender.address.pkh,
      signers: [{ val: "" }],
      threshold: 1,
      ...defaults,
    } as FormValues,
    onSubmit: async ({ value }) => {
      await onSingleSubmit(value);
    },
  });

  const currentValues = useFormSelector(form.store, state => state.values);
  const signersCount = currentValues.signers.length;

  // Each approver row keeps the text typed into it, so a row needs a key that stays with it
  // when another row is removed. The position in the list would hand that text to a neighbour.
  const nextRowKey = useRef(signersCount);
  const [rowKeys, setRowKeys] = useState(() => currentValues.signers.map((_, index) => index));
  const signerFieldNames = currentValues.signers.map(
    (_, index) => `signers[${index}].val` as const
  );

  const openSignPage = useOpenSignPageFormAction({
    SignPage: SignTransactionFormPage,
    signPageExtraData: currentValues,
    FormPage: SelectApproversFormPage,
    defaultFormPageProps: props,
    toOperation,
  });
  const {
    onFormSubmitActionHandlers: [onSingleSubmit],
    isLoading,
  } = useHandleOnSubmitFormActions([openSignPage]);

  const validateSigner = ({ value }: { value: string }): string | undefined => {
    if (value.length === 0) {
      return "Invalid address or contact name";
    }
    if (!isValidImplicitPkh(value)) {
      return "Signer must be valid TZ address";
    }
    const addresses = form.getFieldValue("signers").map(s => s.val);
    if (addresses.filter(address => address === value).length > 1) {
      return "Duplicate approver";
    }
    return undefined;
  };

  const validateThreshold = ({ value }: { value: number }): string | undefined => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return "No. of approvals is required";
    }
    if (value < 1) {
      return "Min no. of approvals is 1";
    }
    const maxSigners = form.getFieldValue("signers").length;
    if (value > maxSigners) {
      return `Max no. of approvals is ${maxSigners}`;
    }
    return undefined;
  };

  return (
    <form.AppForm>
      <ModalContent>
        <ModalBackButton onClick={goBack} />

        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <FormPageHeader
            subTitle="Select the participants of the contract and choose the minimum number of approvals."
            title="Select Approvers"
          />

          <ModalBody>
            <form.AppField mode="array" name="signers">
              {signersField => (
                <>
                  {Array.from({ length: signersCount }, (_, index) => {
                    const label = `${index === 0 ? "Select " : ""}${ordinal(index + 1)} approver`;
                    const inputSize = signersCount > 1 ? "short" : "default";
                    const inputWidth = inputSize === "short" ? "368px" : "100%";
                    return (
                      <form.AppField
                        key={rowKeys[index] ?? `position-${index}`}
                        name={`signers[${index}].val`}
                        validators={{
                          // The duplicate check depends on every other row, so re-run it
                          // when one of them changes, not only when a row is added or removed.
                          onChangeListenTo: [
                            "signers",
                            ...signerFieldNames.filter((_, other) => other !== index),
                          ],
                          onMount: validateSigner,
                          onChange: validateSigner,
                        }}
                      >
                        {() => (
                          <FormFieldControl
                            display="inline-block"
                            width={inputWidth}
                            marginBottom="8px"
                            data-testid={`signer-input-${index}`}
                          >
                            <OwnedImplicitAccountsAutocomplete
                              allowUnknown
                              inputName={`signers.${index}.val`}
                              label={label}
                              size={inputSize}
                              style={{ width: inputWidth }}
                            />
                            {signersCount > 1 && (
                              <IconButton
                                position="absolute"
                                height="24px"
                                marginTop="-36px"
                                marginLeft="374px"
                                background={colors.gray[500]}
                                aria-label="Remove"
                                data-testid={`remove-signer-${index}`}
                                icon=<TrashIcon
                                  width="12px"
                                  height="14px"
                                  stroke={colors.gray[300]}
                                />
                                isRound
                                onClick={() => {
                                  signersField.removeValue(index);
                                  setRowKeys(keys => keys.filter((_, at) => at !== index));
                                }}
                                size="xs"
                                variant="tertiary"
                              />
                            )}
                            <FieldErrorMessage data-testid={`signer-${index}-error`} />
                          </FormFieldControl>
                        )}
                      </form.AppField>
                    );
                  })}
                  <Button
                    paddingLeft={0}
                    onClick={() => {
                      const rowKey = nextRowKey.current;
                      nextRowKey.current += 1;
                      signersField.pushValue({ val: "" });
                      setRowKeys(keys => [...keys, rowKey]);
                    }}
                    type="button"
                    variant="specialCTA"
                  >
                    + Add Approver
                  </Button>
                </>
              )}
            </form.AppField>

            <form.AppField
              name="threshold"
              validators={{
                onChangeListenTo: ["signers"],
                onMount: validateThreshold,
                onChange: validateThreshold,
              }}
            >
              {() => (
                <FormFieldControl marginTop="24px">
                  <FormLabel display="inline">
                    Min No. of approvals:
                    <InputGroup display="inline" marginLeft="10px">
                      <FormNumberInput
                        width="60px"
                        color="white"
                        data-testid="threshold-input"
                        step={1}
                      />
                    </InputGroup>
                  </FormLabel>
                  <Text display="inline" data-testid="max-signers">
                    out of {signersCount}
                  </Text>
                  <FieldErrorMessage data-testid="threshold-error" />
                </FormFieldControl>
              )}
            </form.AppField>
          </ModalBody>
          <ModalFooter>
            <FormSubmitButton width="100%" isLoading={isLoading} size="lg">
              Review
            </FormSubmitButton>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};

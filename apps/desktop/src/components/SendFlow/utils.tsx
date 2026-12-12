import {
  ADD_TO_BATCH,
  useAppForm,
  useDynamicModalContext,
  useFormSelector,
} from "@maroni/components";
import { Box, Button } from "@maroni/components/ui";
import { useQueryClient } from "@tanstack/react-query";
import { type TezosToolkit } from "@taquito/taquito";
import {
  type Account,
  type AccountOperations,
  type EstimatedAccountOperations,
  type Operation,
  estimate,
  executeOperations,
  makeAccountOperations,
  totalFee,
} from "@maroni/core";
import {
  applyOptimisticOperations,
  batchesActions,
  useAppDispatch,
  useAsyncActionHandler,
  useGetBestSignerForAccount,
  useGetImplicitAccount,
  useGetOwnedAccount,
} from "@maroni/state";
import { type ExecuteParams, type RawPkh } from "@maroni/tezos";
import { useState } from "react";

import { SuccessStep } from "./SuccessStep";

// Convert given optional fields to required
// For example:
// type A = {a?:number, b:string}
// RequiredFields<A, "a"> === {a:number, b:string}
type RequiredFields<T, K extends keyof T> = Omit<T, K> & Required<Pick<T, K>>;

export type FormPageProps<T> = { sender?: Account; form?: T | undefined };

// FormPagePropsWithSender is the same as FormPageProps but with sender required,
// Use this when we don't want to give the users options to select the sender
// (e.g. the nft and token form)
export type FormPagePropsWithSender<T> = RequiredFields<FormPageProps<T>, "sender">;

// Form values should always have a sender field.
export type BaseFormValues = { sender: RawPkh };

export type SignPageMode = "single" | "batch";

export type SignPageProps<T = undefined> = {
  goBack?: () => void;
  operations: EstimatedAccountOperations;
  mode: SignPageMode;
  data: T;
};

export const FormSubmitButtons = ({
  isLoading,
  isValid,
  onSingleSubmit,
  onAddToBatch,
  showPreview = true,
}: {
  isLoading: boolean;
  isValid: boolean;
  onSingleSubmit: () => Promise<void>;
  onAddToBatch: () => Promise<void>;
  showPreview?: boolean;
}) => (
  <>
    <Box width="100%">
      {showPreview && (
        <Button
          width="100%"
          marginBottom="16px"
          isDisabled={!isValid}
          isLoading={isLoading}
          onClick={event => {
            event.preventDefault();
            void onSingleSubmit();
          }}
          size="lg"
          type="submit"
        >
          Preview
        </Button>
      )}
      <Button
        width="100%"
        isDisabled={!isValid}
        isLoading={isLoading}
        onClick={event => {
          event.preventDefault();
          void onAddToBatch();
        }}
        size="lg"
        type="submit"
        variant="tertiary"
      >
        {ADD_TO_BATCH}
      </Button>
    </Box>
  </>
);

export const formDefaultValues = <T,>({ sender, form }: FormPageProps<T>) => {
  if (form) {
    return form;
  } else if (sender) {
    return { sender: sender.address.pkh };
  } else {
    return {};
  }
};

// TODO: test this
export const useSignPageHelpers = (
  // the fee & operations you've got from the form
  initialOperations: EstimatedAccountOperations,
  mode: SignPageMode
) => {
  const [estimationFailed, setEstimationFailed] = useState(false);
  const getSigner = useGetImplicitAccount();
  const [operations, setOperations] = useState<EstimatedAccountOperations>(initialOperations);
  const queryClient = useQueryClient();
  const dispatch = useAppDispatch();
  const { isLoading, handleAsyncAction, handleAsyncActionUnsafe } = useAsyncActionHandler();
  const { openWith } = useDynamicModalContext();

  const form = useAppForm({
    defaultValues: {
      signer: operations.signer.address.pkh,
      sender: operations.sender.address.pkh,
      executeParams: operations.estimates,
    } as {
      sender: string;
      signer: string;
      executeParams: ExecuteParams[];
    },
  });

  const signer = useFormSelector(form.store, state => state.values.signer);
  const executeParams = useFormSelector(form.store, state => state.values.executeParams);

  // if it fails then the sign button must be disabled
  // and the user is supposed to either come back to the form and amend it
  // or choose another signer
  // Another signer is estimated on the network the operations were prepared on, whichever is
  // selected by now.
  const reEstimate = async (newSigner: RawPkh) =>
    handleAsyncActionUnsafe(
      async () => {
        const newOperations = await estimate(
          {
            ...operations,
            signer: getSigner(newSigner),
          },
          operations.network
        );
        form.setFieldValue("executeParams", newOperations.estimates);
        setOperations(newOperations);
        setEstimationFailed(false);
      },
      {
        isClosable: true,
        duration: null, // it makes the toast stick until the user closes it
      }
    ).catch(() => setEstimationFailed(true));

  const onSign = async (tezosToolkit: TezosToolkit) =>
    handleAsyncAction(async () => {
      const executedOperations = {
        ...operations,
        estimates: form.getFieldValue("executeParams"),
      };
      const operation = await executeOperations(executedOperations, tezosToolkit);
      applyOptimisticOperations(
        queryClient,
        executedOperations.network,
        executedOperations,
        operation.opHash
      );
      // The signed batch leaves the list once the network has accepted it: the one on the network
      // it was estimated and signed on, whichever network is selected by now.
      if (mode === "batch") {
        dispatch(
          batchesActions.clear({
            pkh: executedOperations.sender.address.pkh,
            network: executedOperations.network,
          })
        );
      }
      await openWith(<SuccessStep hash={operation.opHash} />);
      return operation;
    });

  return {
    fee: totalFee(executeParams),
    estimationFailed,
    operations,
    isLoading,
    form,
    signer: getSigner(signer),
    reEstimate,
    onSign,
  };
};

export const useMakeFormOperations = <FormValues extends BaseFormValues>(
  toOperation: (formValues: FormValues) => Operation
): ((formValues: FormValues) => AccountOperations) => {
  const getAccount = useGetOwnedAccount();
  const getSigner = useGetBestSignerForAccount();

  return (formValues: FormValues) => {
    const sender = getAccount(formValues.sender);
    return makeAccountOperations(sender, getSigner(sender), [toOperation(formValues)]);
  };
};

export const getSmallestUnit = (decimals: number): string => {
  if (decimals < 0) {
    console.warn("Decimals cannot be negative");
    decimals = 0;
  }

  const leadingZeroes = decimals === 0 ? "" : "0." + "0".repeat(decimals - 1);
  return `${leadingZeroes}1`;
};

export const makeValidateDecimals = (decimals: number) => (val: string) => {
  if (val.includes(".")) {
    const decimalPart = val.split(".")[1] ?? "";
    if (decimalPart.length > decimals) {
      return `Please enter a value with up to ${decimals} decimal places`;
    }
  }
  return true;
};

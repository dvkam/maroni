import { Button, type ButtonProps } from "@maroni/components/ui";
import { type SigningType } from "@ecadlabs/beacon-wallet";
import { useQueryClient } from "@tanstack/react-query";
import { type TezosToolkit } from "@taquito/taquito";
import {
  ADD_TO_BATCH,
  FormSubmitButton as BaseFormSubmitButton,
  useAppForm,
  useDynamicModalContext,
  useFormContext,
  useFormSelector,
} from "@maroni/components";
import {
  type Account,
  type AccountOperations,
  type EstimatedAccountOperations,
  type ImplicitAccount,
  type Operation,
  estimate,
  executeOperations,
  makeAccountOperations,
  totalFee,
} from "@maroni/core";
import {
  applyOptimisticOperations,
  useAsyncActionHandler,
  useGetBestSignerForAccount,
  useGetImplicitAccount,
  useGetOwnedAccount,
} from "@maroni/state";
import { type ExecuteParams, type Network, type RawPkh } from "@maroni/tezos";
import { getLogger, useCustomToast } from "@maroni/utils";
import { useRef, useState } from "react";

import { SuccessStep } from "./SuccessStep";

// Convert given optional fields to required
// For example:
// type A = {a?:number, b:string}
// RequiredFields<A, "a"> === {a:number, b:string}
type RequiredFields<T, K extends keyof T> = Omit<T, K> & Required<Pick<T, K>>;

export type FormPageProps<T> = { sender?: Account; form?: T };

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

export type CalculatedSignProps = {
  fee: number;
  isSigning: boolean;
  onSign: (tezosToolkit: TezosToolkit) => Promise<void>;
  network: Network;
};

export type sdkType = "beacon" | "walletconnect";

export type SignRequestId =
  | {
      sdkType: "beacon";
      id: string;
    }
  | {
      sdkType: "walletconnect";
      id: number;
      topic: string;
    };

export type SignHeaderProps = {
  network: Network;
  appName: string;
  appIcon?: string | undefined;
  isScam?: boolean | undefined;
  validationStatus?: "VALID" | "INVALID" | "UNKNOWN" | undefined;
  // The requesting site's address, only when the protocol vouches for it (WalletConnect's Verify).
  verifiedOrigin?: string | undefined;
  requestId: SignRequestId;
};

export type SdkSignPageProps = {
  operation: EstimatedAccountOperations;
  headerProps: SignHeaderProps;
};

export type SignPayloadProps = {
  requestId: SignRequestId;
  appName: string;
  appIcon?: string | undefined;
  payload: string;
  isScam?: boolean | undefined;
  validationStatus?: "VALID" | "INVALID" | "UNKNOWN" | undefined;
  // The requesting site's address, only when the protocol vouches for it (WalletConnect's Verify).
  verifiedOrigin?: string | undefined;
  signer: ImplicitAccount;
  signingType: SigningType;
};

export const FormSubmitButton = ({ title = "Preview", children, ...props }: ButtonProps) => (
  <BaseFormSubmitButton width="full" type="submit" variant="primary" {...props}>
    {children ?? title}
  </BaseFormSubmitButton>
);

/** How a send form was submitted: to sign the operation now, or to queue it in the batch. */
export type SendSubmitMeta = "preview" | "batch";

/**
 * Queues the form's operation in its account's batch instead of signing it now. It can be used
 * when the form could be previewed.
 */
export const AddToBatchButton = ({
  isLoading,
  onAddToBatch,
}: {
  isLoading: boolean;
  onAddToBatch: () => void;
}) => {
  const form = useFormContext();
  const canAdd = useFormSelector(
    form.store,
    state => state.canSubmit && state.isValid && !state.isSubmitting
  );

  return (
    <Button
      width="full"
      isDisabled={!canAdd}
      isLoading={isLoading}
      onClick={onAddToBatch}
      size="lg"
      variant="tertiary"
    >
      {ADD_TO_BATCH}
    </Button>
  );
};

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
  initialOperations: EstimatedAccountOperations
) => {
  const [estimationFailed, setEstimationFailed] = useState(false);
  const getSigner = useGetImplicitAccount();
  const [operations, setOperations] = useState<EstimatedAccountOperations>(initialOperations);
  const queryClient = useQueryClient();
  const { isLoading, handleAsyncAction, handleAsyncActionUnsafe } = useAsyncActionHandler();
  const { openWith } = useDynamicModalContext();
  const toast = useCustomToast();
  const submittedOperation = useRef<Awaited<ReturnType<typeof executeOperations>> | null>(null);

  const form = useAppForm({
    defaultValues: {
      signer: operations.signer.address.pkh,
      sender: operations.sender.address.pkh,
      executeParams: operations.estimates as ExecuteParams[],
    },
  });

  const signer = useFormSelector(form.store, state => state.values.signer);
  const executeParams = useFormSelector(form.store, state => state.values.executeParams);
  const isValid = useFormSelector(form.store, state => state.canSubmit && state.isValid);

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
      if (!submittedOperation.current) {
        const executedOperations = {
          ...operations,
          estimates: form.store.state.values.executeParams,
        };
        const operation = await executeOperations(executedOperations, tezosToolkit);
        submittedOperation.current = operation;
        try {
          applyOptimisticOperations(
            queryClient,
            executedOperations.network,
            executedOperations,
            operation.opHash
          );
        } catch (error) {
          getLogger().error("Failed to update pending operation", {
            error,
            hash: operation.opHash,
          });
        }
      }

      const operation = submittedOperation.current;
      try {
        await openWith(<SuccessStep hash={operation.opHash} />, { canBeOverridden: true });
      } catch (error) {
        getLogger().error("Failed to open operation confirmation", {
          error,
          hash: operation.opHash,
        });
        toast({
          title: "Operation submitted",
          description: operation.opHash,
          status: "success",
          isClosable: true,
        });
      }
      return operation;
    });

  return {
    fee: totalFee(executeParams),
    estimationFailed,
    isValid,
    operations,
    isLoading,
    form,
    signer: getSigner(signer),
    reEstimate,
    onSign,
  };
};

export const useMakeFormOperations = <FormValues extends BaseFormValues>(
  toOperation: (formValues: FormValues) => Operation | Operation[]
): ((formValues: FormValues) => AccountOperations) => {
  const getAccount = useGetOwnedAccount();
  const getSigner = useGetBestSignerForAccount();

  return (formValues: FormValues) => {
    const sender = getAccount(formValues.sender);
    return makeAccountOperations(sender, getSigner(sender), [toOperation(formValues)].flat());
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

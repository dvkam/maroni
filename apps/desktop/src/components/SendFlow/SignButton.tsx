import { useAppForm, useFieldError } from "@maroni/components";
import { Alert, AlertDescription, Box, Button, useToast } from "@maroni/components/ui";
import { type TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";
import {
  type ImplicitAccount,
  type LedgerAccount,
  type MnemonicAccount,
  type SecretKeyAccount,
  type SocialAccount,
} from "@maroni/core";
import { PasswordWaitError, WrongPasswordError } from "@maroni/crypto";
import * as Auth from "@maroni/social-auth";
import {
  useAsyncActionHandler,
  useGetProtocolSettings,
  useGetSecretKey,
  useSelectedNetwork,
} from "@maroni/state";
import {
  ChainMismatchError,
  type Network,
  SignerMismatchError,
  isTz5Address,
  makeToolkit,
} from "@maroni/tezos";
import { useId, useState } from "react";

import { FormErrorMessage } from "../FormErrorMessage";
import { FieldErrorMessage, FormFieldControl } from "../FormFields";
import { PasswordInput, validatePassword } from "../PasswordInput";

// `submitError` is what the last submission said about the password, such as that it was wrong.
const SignPasswordField = ({ submitError }: { submitError: string | null }) => {
  const { isInvalid, isVisible } = useFieldError();
  const errorId = useId();
  const hasError = isVisible || submitError !== null;

  return (
    <FormFieldControl marginY="16px" isInvalid={isInvalid || submitError !== null}>
      <PasswordInput aria-describedby={hasError ? errorId : undefined} data-testid="password" />
      {submitError === null ? (
        <FieldErrorMessage id={errorId} />
      ) : (
        <FormErrorMessage id={errorId}>{submitError}</FormErrorMessage>
      )}
    </FormFieldControl>
  );
};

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
  text?: string;
} & SignButtonNetwork;

export const SignButton = ({
  signer,
  onSubmit,
  isLoading: externalIsLoading,
  isDisabled,
  isOuterFormValid = true,
  isOffChainSign = false,
  text,
  network: operationsNetwork,
}: SignButtonProps) => {
  const selectedNetwork = useSelectedNetwork();
  const network = operationsNetwork ?? selectedNetwork;
  const { tz5AccountEnable } = useGetProtocolSettings(network);
  const isTz5BroadcastDisabled =
    !isOffChainSign && isTz5Address(signer.address.pkh) && !tz5AccountEnable;

  const getSecretKey = useGetSecretKey();
  const toast = useToast();
  const { isLoading: internalIsLoading, handleAsyncAction } = useAsyncActionHandler();
  const isLoading = internalIsLoading || externalIsLoading;

  // A wrong password, or a wait after too many, is said at the field as well as in a toast, which
  // closes by itself. It stays until the password is edited.
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const getSecretKeyFor = async (account: MnemonicAccount | SecretKeyAccount, password: string) => {
    try {
      return await getSecretKey(account, password);
    } catch (error) {
      if (error instanceof WrongPasswordError || error instanceof PasswordWaitError) {
        setPasswordError(error.message);
      }
      throw error;
    }
  };

  const onMnemonicSign = async ({ password }: { password: string }) =>
    handleAsyncAction(async () => {
      const secretKey = await getSecretKeyFor(signer as MnemonicAccount, password);
      return onSubmit(await makeToolkit({ type: "mnemonic", secretKey, network, account: signer }));
    });

  const onSecretKeySign = async ({ password }: { password: string }) =>
    handleAsyncAction(async () => {
      const secretKey = await getSecretKeyFor(signer as SecretKeyAccount, password);
      return onSubmit(
        await makeToolkit({ type: "secret_key", secretKey, network, account: signer })
      );
    });

  const passwordForm = useAppForm({
    defaultValues: { password: "" },
    listeners: {
      onChange: () => setPasswordError(null),
    },
    onSubmit: async ({ value }) => {
      setPasswordError(null);
      if (signer.type === "mnemonic") {
        await onMnemonicSign(value);
      } else if (signer.type === "secret_key") {
        await onSecretKeySign(value);
      }
    },
  });

  const onSocialSign = async () =>
    handleAsyncAction(async () => {
      const { secretKey } = await Auth.forIDP((signer as SocialAccount).idp).getCredentials();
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
      // A mismatch message already says what to do; the generic hint would contradict it.
      error =>
        error instanceof SignerMismatchError || error instanceof ChainMismatchError
          ? {}
          : {
              description: `${error.message} Please connect your ledger, open Tezos app and try submitting transaction again`,
              status: "error",
            }
    ).finally(() => toast.close("ledger-sign-toast"));

  switch (signer.type) {
    case "secret_key":
    case "mnemonic":
      return (
        <Box width="100%">
          <passwordForm.AppForm>
            {isTz5BroadcastDisabled && (
              <Alert
                marginBottom="12px"
                borderRadius="8px"
                data-testid="tz5-disabled-notice"
                role="alert"
                status="warning"
              >
                <AlertDescription fontSize="sm">
                  Post-quantum (tz5) accounts are not enabled on {network.name} yet. Switch to a
                  testnet with tz5 enabled to broadcast operations.
                </AlertDescription>
              </Alert>
            )}
            <passwordForm.AppField
              name="password"
              validators={{
                onMount: ({ value }) => validatePassword(value),
                onChange: ({ value }) => validatePassword(value),
              }}
            >
              {() => <SignPasswordField submitError={passwordError} />}
            </passwordForm.AppField>
            <passwordForm.Subscribe selector={state => state.canSubmit}>
              {isPasswordValid => (
                <Button
                  width="100%"
                  marginTop="8px"
                  isDisabled={
                    Boolean(isDisabled) ||
                    isTz5BroadcastDisabled ||
                    !isPasswordValid ||
                    !isOuterFormValid
                  }
                  isLoading={Boolean(isLoading)}
                  onClick={event => {
                    event.preventDefault();
                    void passwordForm.handleSubmit();
                  }}
                  size="lg"
                  type="submit"
                >
                  {text || "Submit Transaction"}
                </Button>
              )}
            </passwordForm.Subscribe>
          </passwordForm.AppForm>
        </Box>
      );
    case "social":
      return (
        <Button
          width="100%"
          isDisabled={Boolean(isDisabled) || !isOuterFormValid}
          isLoading={Boolean(isLoading)}
          onClick={onSocialSign}
          size="lg"
        >
          {text || "Sign with social"}
        </Button>
      );
    case "ledger":
      return (
        <Button
          width="100%"
          isDisabled={Boolean(isDisabled) || !isOuterFormValid}
          isLoading={Boolean(isLoading)}
          onClick={onLedgerSign}
          size="lg"
        >
          {text || "Sign with Ledger"}
        </Button>
      );
  }
};

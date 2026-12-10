import { Alert, AlertDescription, Box, Button, FormControl, useToast } from "@maroni/components/ui";
import { type TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";
import {
  type ImplicitAccount,
  type LedgerAccount,
  type MnemonicAccount,
  type SecretKeyAccount,
  type SocialAccount,
} from "@maroni/core";
import * as Auth from "@maroni/social-auth";
import {
  useAsyncActionHandler,
  useGetProtocolSettings,
  useGetSecretKey,
  useSelectedNetwork,
} from "@maroni/state";
import { type Network, getPublicKeyPairFromSk, isTz5Address, makeToolkit } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import { FormProvider, useForm, useFormState } from "react-hook-form";

import { FormErrorMessage } from "../FormErrorMessage";
import { PasswordInput } from "../PasswordInput";

export const SignButton = ({
  signer,
  onSubmit,
  isLoading: externalIsLoading,
  isDisabled,
  isOffChainSign = false,
  text,
  network: preferredNetwork,
}: {
  onSubmit: (tezosToolkit: TezosToolkit) => Promise<BatchWalletOperation | void>;
  signer: ImplicitAccount;
  isLoading?: boolean;
  isDisabled?: boolean;
  isOffChainSign?: boolean;
  text?: string; // TODO: after FillStep migration change to the header value from SignPage
  network?: Network | undefined;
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

  const { isValid: isOuterFormValid } = useFormState();

  const isButtonDisabled =
    isDisabled || isTz5BroadcastDisabled || !isPasswordValid || !isOuterFormValid;

  const getSecretKey = useGetSecretKey();
  const toast = useToast();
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
      const { secretKey } = await Auth.forIDP((signer as SocialAccount).idp).getCredentials();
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
      error => ({
        description: `${error.message} Please connect your ledger, open Tezos app and try submitting transaction again`,
        status: "error",
      })
    ).finally(() => toast.close("ledger-sign-toast"));

  switch (signer.type) {
    case "secret_key":
    case "mnemonic":
      return (
        <Box width="100%">
          <FormProvider {...form}>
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
            <FormControl isInvalid={!!errors.password} marginY="16px">
              <PasswordInput data-testid="password" inputName="password" />
              {errors.password && <FormErrorMessage>{errors.password.message}</FormErrorMessage>}
            </FormControl>
            <Button
              width="100%"
              marginTop="8px"
              isDisabled={isButtonDisabled}
              isLoading={Boolean(isLoading)}
              onClick={handleSubmit(signer.type === "mnemonic" ? onMnemonicSign : onSecretKeySign)}
              size="lg"
              type="submit"
            >
              {text || "Submit Transaction"}
            </Button>
          </FormProvider>
        </Box>
      );
    case "social":
      return (
        <Button
          width="100%"
          isDisabled={Boolean(isDisabled)}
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
          isDisabled={Boolean(isDisabled)}
          isLoading={Boolean(isLoading)}
          onClick={onLedgerSign}
          size="lg"
        >
          {text || "Sign with Ledger"}
        </Button>
      );
  }
};

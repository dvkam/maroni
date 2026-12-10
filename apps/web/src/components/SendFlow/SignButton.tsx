import {
  Alert,
  AlertDescription,
  Box,
  Button,
  Divider,
  FormControl,
  FormErrorMessage,
  FormLabel,
  Input,
  VStack,
} from "@maroni/components/ui";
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
import { useEffect } from "react";
import { FormProvider, useForm, useFormContext } from "react-hook-form";

// Social sign-in (Torus) is large and only social accounts need it, so it is loaded on demand.
const loadSocialAuth = () => import("@maroni/social-auth");

export const SignButton = ({
  signer,
  onSubmit,
  isLoading: externalIsLoading,
  isDisabled,
  isOffChainSign = false,
  text = "Confirm transaction",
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

  useEffect(() => {
    // Fetch the chunk ahead of the click so the sign-in popup opens promptly.
    if (signer.type === "social") {
      void loadSocialAuth().catch(() => undefined);
    }
  }, [signer.type]);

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
      const { forIDP } = await loadSocialAuth();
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
      error => ({
        description: `${error.message} Please connect your ledger, open Tezos app and try submitting transaction again`,
        status: "error",
      })
    ).finally(() => toast.close?.("ledger-sign-toast"));

  switch (signer.type) {
    case "secret_key":
    case "mnemonic":
      return (
        <Box width="full">
          <FormProvider {...form}>
            <VStack alignItems="start" spacing="30px">
              <Divider />
              {isTz5BroadcastDisabled && (
                <Alert
                  width="full"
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
              <FormControl isInvalid={!!errors.password}>
                <FormLabel>Password</FormLabel>
                <Input
                  data-testid="password"
                  type="password"
                  {...form.register("password", { required: "Password is required" })}
                />
                {errors.password && <FormErrorMessage>{errors.password.message}</FormErrorMessage>}
              </FormControl>
              <Button
                width="full"
                isDisabled={isButtonDisabled}
                isLoading={Boolean(isLoading)}
                onClick={handleSubmit(
                  signer.type === "mnemonic" ? onMnemonicSign : onSecretKeySign
                )}
                size="lg"
                type="submit"
                variant="primary"
              >
                {text}
              </Button>
            </VStack>
          </FormProvider>
        </Box>
      );
    case "social":
      return (
        <Button
          width="full"
          isDisabled={Boolean(isDisabled)}
          isLoading={Boolean(isLoading)}
          onClick={onSocialSign}
          size="lg"
          variant="primary"
        >
          {text}
        </Button>
      );
    case "ledger":
      return (
        <Button
          width="full"
          isDisabled={Boolean(isDisabled)}
          isLoading={Boolean(isLoading)}
          onClick={onLedgerSign}
          size="lg"
          variant="primary"
        >
          {text}
        </Button>
      );
  }
};

import {
  Alert,
  AlertDescription,
  Box,
  Button,
  Divider,
  FormControl,
  FormLabel,
  Input,
  VStack,
} from "@maroni/components/ui";
import {
  FormFieldError,
  useAppForm,
  useFieldContext,
  useFieldError,
  useFormSelector,
} from "@maroni/components";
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
  useRefreshSignInIdentity,
  useSelectedNetwork,
} from "@maroni/state";
import { type Network, SignerMismatchError, isTz5Address, makeToolkit } from "@maroni/tezos";
import { useCustomToast } from "@maroni/utils";
import { useEffect } from "react";

const SignPasswordField = () => {
  const field = useFieldContext<string>();
  const value = useFormSelector(field.store, state => state.value);
  const { isVisible } = useFieldError();

  return (
    <FormControl isInvalid={isVisible}>
      <FormLabel>Password</FormLabel>
      <Input
        data-testid="password"
        name={field.name}
        onBlur={field.handleBlur}
        onChange={event => field.handleChange(event.target.value)}
        type="password"
        value={value}
      />
      <FormFieldError />
    </FormControl>
  );
};

const validateRequiredPassword = ({ value }: { value: string }) =>
  value.length > 0 ? undefined : "Password is required";

// Social sign-in (Torus) is large and only social accounts need it, so it is loaded on demand.
const loadSocialAuth = () => import("@maroni/social-auth");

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
  text = "Confirm transaction",
  network: operationsNetwork,
}: SignButtonProps) => {
  const selectedNetwork = useSelectedNetwork();
  const network = operationsNetwork ?? selectedNetwork;
  const { tz5AccountEnable } = useGetProtocolSettings(network);
  const isTz5BroadcastDisabled =
    !isOffChainSign && isTz5Address(signer.address.pkh) && !tz5AccountEnable;

  const getSecretKey = useGetSecretKey();
  const refreshSignInIdentity = useRefreshSignInIdentity();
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
      } else {
        await onSecretKeySign(value);
      }
    },
  });

  const isPasswordValid = useFormSelector(form.store, state => state.canSubmit && state.isValid);

  const isButtonDisabled =
    Boolean(isDisabled) || isTz5BroadcastDisabled || !isPasswordValid || !isOuterFormValid;

  const onSocialSign = async () =>
    handleAsyncAction(async () => {
      const socialSigner = signer as SocialAccount;
      const { forIDP } = await loadSocialAuth();
      const { secretKey, email, name } = await forIDP(socialSigner.idp).getCredentials();
      // makeToolkit refuses a sign-in that is not the one this account belongs to.
      const toolkit = await makeToolkit({ type: "social", secretKey, network, account: signer });
      // The address of the key that signed in, so the identity is only recorded for its account.
      const signedInPkh = await toolkit.signer.publicKeyHash();
      refreshSignInIdentity(socialSigner, { pkh: signedInPkh, email, name });
      return onSubmit(toolkit);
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
      error =>
        error instanceof SignerMismatchError
          ? {}
          : {
              description: `${error.message} Please connect your ledger, open Tezos app and try submitting transaction again`,
              status: "error",
            }
    ).finally(() => toast.close?.("ledger-sign-toast"));

  switch (signer.type) {
    case "secret_key":
    case "mnemonic":
      return (
        <Box width="full">
          <form.AppForm>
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
              <form.AppField
                name="password"
                validators={{
                  onMount: validateRequiredPassword,
                  onChange: validateRequiredPassword,
                }}
              >
                {() => <SignPasswordField />}
              </form.AppField>
              <Button
                width="full"
                isDisabled={isButtonDisabled}
                isLoading={Boolean(isLoading)}
                onClick={event => {
                  event.preventDefault();
                  void form.handleSubmit();
                }}
                size="lg"
                type="submit"
                variant="primary"
              >
                {text}
              </Button>
            </VStack>
          </form.AppForm>
        </Box>
      );
    case "social":
      return (
        <Button
          width="full"
          isDisabled={Boolean(isDisabled) || !isOuterFormValid}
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
          isDisabled={Boolean(isDisabled) || !isOuterFormValid}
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

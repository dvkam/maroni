import {
  Box,
  Button,
  Center,
  Flex,
  type FlexProps,
  Heading,
  Icon,
  Text,
} from "@maroni/components/ui";
import { type ImplicitAccount, type SocialAccount } from "@maroni/core";
import {
  type AccountsBackup,
  clearStorageWithReload,
  useAsyncActionHandler,
  useLoginToWallet,
} from "@maroni/state";
import { useEffect, useState } from "react";
import { FormProvider, useForm, useFormState } from "react-hook-form";

import { LoginButton } from "./LoginButton";
import { LogoLightIcon, TezosLogoIcon } from "../../assets/icons";
import { PasswordInput } from "../../components/PasswordInput";
import { useColor } from "../../styles/useColor";
import { setupPersistence } from "../../utils/store";

const getInitialAccounts = (): AccountsBackup | null => {
  const accounts = localStorage.getItem("persist:accounts");
  if (!accounts) {
    return null;
  }
  try {
    return JSON.parse(accounts) as AccountsBackup;
  } catch {
    return null;
  }
};

export const SessionLogin = () => {
  const color = useColor();

  const [defaultAccount] = useState(() => {
    const accounts = getInitialAccounts();
    if (!accounts?.defaultAccount) {
      return null;
    }
    try {
      return JSON.parse(accounts.defaultAccount) as ImplicitAccount;
    } catch {
      return null;
    }
  });

  const [loginError, setLoginError] = useState<string | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const { isLoading, handleLogin } = useLoginToWallet(defaultAccount, setupPersistence);
  const { handleAsyncAction } = useAsyncActionHandler();

  const form = useForm({
    defaultValues: {
      password: "",
    },
    mode: "onChange",
  });
  const { isValid } = useFormState({ control: form.control });

  const passwordValue = form.watch("password");
  useEffect(() => {
    setLoginError(null);
  }, [passwordValue]);

  const handleSubmit = () =>
    handleAsyncAction(async () => {
      setLoginError(null);
      if (!defaultAccount) {
        setLoginError(
          "Wallet metadata could not be read. Use Reset wallet below if you want to clear local data."
        );
        setConfirmingReset(true);
        return;
      }

      try {
        if (defaultAccount.type === "social") {
          await handleLogin<SocialAccount>()();
        } else {
          const initialAccounts = getInitialAccounts();
          if (!initialAccounts) {
            setLoginError("Wallet data is unavailable. Reset the wallet to start again.");
            return;
          }
          await handleLogin()(initialAccounts, { password: form.getValues().password });
        }
      } catch (error: unknown) {
        const message =
          error instanceof Error && error.message
            ? error.message
            : "Invalid password. Please try again.";
        setLoginError(message);
      }
    });

  return (
    <FormProvider {...form}>
      <Flex alignItems={{ base: "end", md: "center" }} justifyContent="center" minHeight="100vh">
        <Flex
          alignItems="center"
          alignContent="start"
          flexDirection="column"
          gap="28px"
          width={{ base: "full", md: "510px" }}
          maxWidth="100%"
          padding={{ base: "36px", md: "36px 42px" }}
          color={color("700")}
          fontSize="14px"
          border="1px solid"
          borderColor={color("100")}
          borderTopRadius="30px"
          borderBottomRadius={{ base: 0, md: "30px" }}
          backgroundColor={color("white")}
        >
          <Flex alignItems="center" justifyContent="end" flexDirection="column" gridArea="header">
            <Icon as={LogoLightIcon} width="42px" height="42px" />
            <Heading marginTop="18px" color={color("900")} size={{ base: "2xl", md: "3xl" }}>
              Welcome back!
            </Heading>
            <Text marginTop="6px" color={color("600")} size={{ base: "md", md: "lg" }}>
              You need to sign back in to use your wallet.
            </Text>
          </Flex>
          {defaultAccount?.type === "social" ? (
            <LoginButton
              idp={defaultAccount.idp}
              isLoading={isLoading}
              onSubmit={handleSubmit}
              prefix="Sign in with"
            />
          ) : (
            <form
              aria-label="Unlock wallet"
              onSubmit={form.handleSubmit(handleSubmit)}
              style={{ width: "100%", display: "flex", flexDirection: "column", gap: "16px" }}
            >
              <PasswordInput inputName="password" />
              <Box aria-live="polite" minHeight="22px" role="alert">
                {loginError && (
                  <Text color={color("red")} data-testid="session-login-error" size="sm">
                    {loginError}
                  </Text>
                )}
              </Box>
              <Button
                width="full"
                isDisabled={!isValid}
                isLoading={isLoading}
                size="lg"
                type="submit"
                variant="primary"
              >
                Unlock
              </Button>
            </form>
          )}

          {confirmingReset ? (
            <Flex
              flexDirection="column"
              gap="12px"
              width="full"
              padding="16px"
              border="1px solid"
              borderColor={color("red")}
              borderRadius="16px"
              data-testid="reset-wallet-confirmation"
            >
              <Text color={color("900")} fontWeight="600" size="sm">
                Reset wallet on this browser?
              </Text>
              <Text color={color("600")} size="sm">
                This clears local wallet data. You will need your recovery phrase or backup file to
                restore your accounts.
              </Text>
              <Flex gap="10px" width="full">
                <Button
                  flex={1}
                  onClick={() => setConfirmingReset(false)}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  Cancel
                </Button>
                <Button
                  flex={1}
                  onClick={clearStorageWithReload}
                  size="sm"
                  type="button"
                  variant="alert"
                >
                  Reset wallet
                </Button>
              </Flex>
            </Flex>
          ) : (
            <Button
              onClick={() => setConfirmingReset(true)}
              size="sm"
              type="button"
              variant="ghost"
            >
              Forgot password? Reset wallet
            </Button>
          )}

          <Logo alignSelf="end" gridArea="tezos-logo" />
        </Flex>
      </Flex>
    </FormProvider>
  );
};

const Logo = (props: FlexProps) => (
  <Center gap="10px" width="full" {...props}>
    <Text color="gray.400" size="sm">
      Powered by
    </Text>
    <Icon as={TezosLogoIcon} width="auto" height={{ base: "24px", md: "36px" }} color="gray.400" />
  </Center>
);

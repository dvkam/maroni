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
import { FormSubmitButton, useAppForm } from "@maroni/components";
import { type ImplicitAccount, type SocialAccount } from "@maroni/core";
import {
  type AccountsBackup,
  clearStorageWithReload,
  hasPasskeyUnlock,
  readStoredAccountsRecord,
  removePasskeyUnlock,
  useAsyncActionHandler,
  useLoginToWallet,
  usePasswordCheck,
} from "@maroni/state";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";

import { LoginButton } from "./LoginButton";
import { LogoLightIcon, TezosLogoIcon } from "../../assets/icons";
import { PasswordInput } from "../../components/PasswordInput";
import { useColor } from "../../styles/useColor";
import { hasFinePointer } from "../../utils/finePointer";
import { loadPasskeyUnlock } from "../../utils/loadPasskeyUnlock";
import { clearLockReason, readLockReason } from "../../utils/lockWallet";
import { canUsePasskeys } from "../../utils/passkeySupport";
import { clearQueryCacheBeforeLeaving } from "../../utils/queryCache";
import { setupPersistence } from "../../utils/store";

// Read by assistive technology, not shown.
const VISUALLY_HIDDEN: CSSProperties = {
  position: "absolute",
  width: "1px",
  height: "1px",
  margin: "-1px",
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
};

// Said when the code of passkey unlock could not be loaded, for example while offline.
const PASSKEY_UNAVAILABLE = "Passkey unlock isn't available right now. Use your password.";

// The password field after a passkey prompt that did not unlock. A touch screen keeps its
// keyboard closed until the field is tapped.
const focusPasswordField = (form: HTMLFormElement | null) => {
  const field = form?.querySelector<HTMLInputElement>('input[name="password"]');
  if (field && hasFinePointer()) {
    field.focus();
  }
};

const getInitialAccounts = (): AccountsBackup | null => {
  const accounts = readStoredAccountsRecord();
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

  // Why this tab locked itself, when it did. It is said on this screen only. It is on screen from
  // the first paint, so it moves nothing; assistive technology hears it once, from a status that
  // is filled after the screen is there.
  const [lockReason] = useState(readLockReason);
  const statusRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    clearLockReason();
    if (
      statusRef.current !== null &&
      lockReason !== null &&
      statusRef.current.textContent !== lockReason
    ) {
      statusRef.current.textContent = lockReason;
    }
  }, [lockReason]);

  const [loginError, setLoginError] = useState<string | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const resettingRef = useRef(false);

  const handleResetWallet = async () => {
    if (resettingRef.current) {
      return;
    }
    resettingRef.current = true;
    setIsResetting(true);
    await clearQueryCacheBeforeLeaving().catch(() => {});
    clearStorageWithReload();
  };

  const { isLoading, handleLogin } = useLoginToWallet(
    defaultAccount,
    setupPersistence,
    "storedWallet"
  );
  const { handleAsyncAction } = useAsyncActionHandler();
  // A wrong password, or a wait after too many, is said under the field, and only there. Any
  // other failure is a notice.
  const passwordCheck = usePasswordCheck();
  const loginErrorId = useId();
  const shownError = passwordCheck.error ?? loginError;

  // Offered only where it was turned on in this browser and passkeys work; the password stays.
  const [offersPasskey, setOffersPasskey] = useState(() => hasPasskeyUnlock() && canUsePasskeys());
  const [isPasskeyPending, setIsPasskeyPending] = useState(false);
  // After a passkey prompt that did not unlock, the person can stop the offer here.
  const [offersTurnOff, setOffersTurnOff] = useState(false);
  const passkeyPendingRef = useRef(false);
  const passwordFormRef = useRef<HTMLFormElement>(null);
  const passkeyButtonRef = useRef<HTMLButtonElement>(null);

  // Only ever from this button: nothing prompts for the passkey on load, focus or a timer. A
  // prompt that does not unlock is no wrong password; the count of those stays as it is.
  const handlePasskeyUnlock = async () => {
    if (passkeyPendingRef.current) {
      return;
    }
    passkeyPendingRef.current = true;
    setIsPasskeyPending(true);
    setLoginError(null);
    passwordCheck.clear();
    let failure: string | null;
    try {
      failure = await (await loadPasskeyUnlock()).tryUnlockTabWithPasskey();
    } catch {
      failure = PASSKEY_UNAVAILABLE;
    }
    // Once unlocked, the wallet replaces this screen; the button stays busy until it does.
    if (failure === null) {
      return;
    }
    passkeyPendingRef.current = false;
    setIsPasskeyPending(false);
    setLoginError(failure);
    // A value that will never open has been removed: the button goes with it.
    const isStillOn = hasPasskeyUnlock();
    setOffersPasskey(isStillOn);
    setOffersTurnOff(isStillOn);
    focusPasswordField(passwordFormRef.current);
  };

  // The prompt starts only from a trusted click: one the browser made from the person's own
  // pointer or keyboard. Clicks a script makes, `window.maroniApi.invoke`, `press` and `pressKey`
  // included, are marked untrusted by the browser and do nothing here. The listener is a native
  // one, as in CommandConfirmation, so it reads `isTrusted` from the browser's own event.
  useEffect(() => {
    const button = passkeyButtonRef.current;
    const unlockByPerson = (event: MouseEvent) => {
      if (event.isTrusted) {
        void handlePasskeyUnlock();
      }
    };
    button?.addEventListener("click", unlockByPerson);
    return () => button?.removeEventListener("click", unlockByPerson);
  });

  // A passkey deleted from the passkey manager fails like a cancelled prompt, and the two cannot
  // always be told apart, so nothing is removed on a failure by itself. This removes the stored
  // value without the password: it only ever makes unlocking stricter.
  const handleTurnOffPasskey = () => {
    removePasskeyUnlock();
    setOffersPasskey(false);
    setOffersTurnOff(false);
    setLoginError(null);
    focusPasswordField(passwordFormRef.current);
  };

  const handleSubmit = (password = "") =>
    handleAsyncAction(async () => {
      setLoginError(null);
      if (!defaultAccount) {
        setLoginError(
          "Wallet metadata could not be read. Use Reset wallet below if you want to clear local data."
        );
        setConfirmingReset(true);
        return;
      }

      if (defaultAccount.type === "social") {
        await handleLogin<SocialAccount>()();
        return;
      }
      const initialAccounts = getInitialAccounts();
      if (!initialAccounts) {
        setLoginError("Wallet data is unavailable. Reset the wallet to start again.");
        return;
      }
      await passwordCheck.run(async () => handleLogin()(initialAccounts, { password }));
    });

  const form = useAppForm({
    defaultValues: {
      password: "",
    },
    listeners: {
      onChange: () => {
        setLoginError(null);
        passwordCheck.clear();
      },
    },
    onSubmit: async ({ value }) => {
      await handleSubmit(value.password);
    },
  });

  return (
    <form.AppForm>
      <Flex
        alignItems={{ base: "end", md: "center" }}
        justifyContent="center"
        minHeight="var(--maroni-viewport-height)"
      >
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
            <Text
              marginTop="6px"
              color={color("600")}
              textAlign="center"
              style={{ textWrap: "balance" }}
              // The status below reads a reason out; this copy would say it a second time.
              {...(lockReason === null ? {} : { "aria-hidden": true })}
              data-testid="lock-screen-reason"
              size={{ base: "md", md: "lg" }}
            >
              {lockReason ?? "You need to sign back in to use your wallet."}
            </Text>
            {lockReason !== null && <span ref={statusRef} role="status" style={VISUALLY_HIDDEN} />}
          </Flex>
          {defaultAccount?.type === "social" ? (
            <LoginButton
              idp={defaultAccount.idp}
              isLoading={isLoading}
              onSubmit={() => handleSubmit()}
              prefix="Sign in with"
            />
          ) : (
            <form
              ref={passwordFormRef}
              aria-label="Unlock wallet"
              onSubmit={event => {
                event.preventDefault();
                void form.handleSubmit();
              }}
              style={{ width: "100%", display: "flex", flexDirection: "column", gap: "16px" }}
            >
              <PasswordInput
                inputName="password"
                {...(passwordCheck.error === null
                  ? {}
                  : { "aria-describedby": loginErrorId, isInvalid: true })}
              />
              {/* Always there, with room for one line, so that a message neither moves the
                  button nor goes unannounced. */}
              <Box id={loginErrorId} minHeight="22px" role="alert">
                {shownError !== null && (
                  <Text color="error" data-testid="session-login-error" size="sm">
                    {shownError}
                  </Text>
                )}
              </Box>
              <FormSubmitButton width="full" isLoading={isLoading} size="lg" variant="primary">
                Unlock
              </FormSubmitButton>
              {offersPasskey && (
                <Button
                  ref={passkeyButtonRef}
                  width="full"
                  isDisabled={isLoading || isPasskeyPending}
                  isLoading={isPasskeyPending}
                  loadingText="Waiting for your passkey…"
                  size="lg"
                  type="button"
                  variant="tertiary"
                >
                  Unlock with passkey
                </Button>
              )}
              {offersPasskey && offersTurnOff && (
                <Button
                  alignSelf="center"
                  isDisabled={isPasskeyPending}
                  onClick={handleTurnOffPasskey}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Turn off passkey unlock
                </Button>
              )}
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
                  isDisabled={isResetting}
                  onClick={() => setConfirmingReset(false)}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  Cancel
                </Button>
                <Button
                  flex={1}
                  isDisabled={isResetting}
                  isLoading={isResetting}
                  onClick={() => void handleResetWallet()}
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
    </form.AppForm>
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

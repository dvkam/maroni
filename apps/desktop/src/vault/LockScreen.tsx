import { FormSubmitButton, useAppForm } from "@maroni/components";
import { Box, Button, Center, Flex, Heading, Text, VStack } from "@maroni/components/ui";
import { IDLE_LOCK_MS, useAsyncActionHandler, usePasswordCheck } from "@maroni/state";
import { useEffect, useRef } from "react";

import { type LockNotice, type VaultForm, type VaultState } from "./vault";
import BackgroundImage from "../assets/onboarding/background_image.png";
import { AppVersion } from "../components/AppVersion";
import { FieldErrorMessage, FormFieldControl } from "../components/FormFields";
import { MaroniLogo } from "../components/MaroniLogo";
import {
  PasswordField,
  type PasswordFieldError,
  PasswordInput,
  validatePassword,
  validateStrongPassword,
} from "../components/PasswordInput";
import colors from "../style/colors";

/** The vault states the lock screen shows: every one but a wallet being set up or open. */
export type LockScreenState = Exclude<VaultState, { status: "empty" } | { status: "open" }>;

export type LockScreenProps = {
  readonly state: LockScreenState;
  /** Opens the wallet with its password. A wrong one rejects with a `WrongPasswordError`. */
  readonly onUnlock: (password: string) => Promise<void>;
  /** Converts an earlier wallet without a password under the one chosen. */
  readonly onChoose: (password: string) => Promise<void>;
  /** Opens the Off-board dialog. */
  readonly onOffboard: () => void;
  /** Reads storage again, by reloading the page. */
  readonly onTryAgain: () => void;
};

// The texts of the screen (plan 4, section 5).
const UNLOCK_TITLE = "Unlock Maroni";
const CHOOSE_TITLE = "Choose a password";
const UNLOCK_LINE = "Enter your password to open your wallet.";
// Why the wallet locked, said once in place of the line above, after the reload that locked it.
// A lock by the person says nothing more.
const NOTICE_LINES: Readonly<Record<LockNotice, string>> = {
  restored: "Your backup is restored. Unlock it with its password.",
  // In whole minutes, as the web app's lock screen says it (apps/web/src/utils/lockWallet.ts).
  idle: `Maroni locked after ${IDLE_LOCK_MS / 60_000} minutes without use.`,
  system: "Maroni locked when your computer went to sleep or was locked.",
};
const unlockLine = (notice: LockNotice | null) =>
  notice === null ? UNLOCK_LINE : NOTICE_LINES[notice];
const EARLIER_LINE =
  "Maroni now encrypts your whole wallet on this computer. Enter your password to encrypt it and open it.";
const CHOOSE_LINE =
  "Maroni now encrypts your whole wallet on this computer and opens it with a password. Your wallet has no password yet because it has only Ledger or social accounts.";
const UNREADABLE_TITLE = "Maroni can't open this wallet";
const UNREADABLE_LINE =
  "The wallet stored on this computer can't be read. To start again, off-board, then restore your backup file or import your seed phrases.";
const STORAGE_TITLE = "Maroni can't read this wallet right now";
const STORAGE_LINE =
  "Maroni couldn't read the wallet stored on this computer. Nothing was changed. Try again, or off-board to start over.";
const CONVERSION_FAILED = "Maroni couldn't encrypt your wallet. Nothing was removed. Try again.";
const WRITE_FAILED =
  "Maroni couldn't write your wallet to this computer's storage. Nothing was removed. Try again.";
const UNLOCKING = "Unlocking…";
const ENCRYPTING = "Encrypting your wallet…";

type FormView = {
  readonly form: VaultForm;
  readonly line: string;
  /** What the button says while the submission runs. */
  readonly busyText: string;
  /** The vault is opening the wallet: the form waits. */
  readonly busy: boolean;
  /** A failure to show above the form. */
  readonly failure: string | null;
};

// What the form shows in each state that has one.
const formView = (state: LockScreenState): FormView | null => {
  switch (state.status) {
    case "locked":
      return {
        form: "unlock",
        line: unlockLine(state.notice),
        busyText: UNLOCKING,
        busy: false,
        failure: null,
      };
    case "earlier":
      return state.hasPassword
        ? { form: "unlock", line: EARLIER_LINE, busyText: ENCRYPTING, busy: false, failure: null }
        : { form: "choose", line: CHOOSE_LINE, busyText: ENCRYPTING, busy: false, failure: null };
    case "opening": {
      const busyText = state.encrypting ? ENCRYPTING : UNLOCKING;
      if (state.form === "choose") {
        return { form: "choose", line: CHOOSE_LINE, busyText, busy: true, failure: null };
      }
      const line = state.encrypting ? EARLIER_LINE : unlockLine(state.notice);
      return { form: "unlock", line, busyText, busy: true, failure: null };
    }
    case "failed":
      if (state.reason === "unreadableRecord" || state.form === null) {
        return null;
      }
      return {
        form: state.form,
        // A failed encryption of an earlier wallet is tried again as that: same line, same busy text.
        line: state.form === "choose" ? CHOOSE_LINE : state.encrypting ? EARLIER_LINE : UNLOCK_LINE,
        busyText: state.form === "choose" || state.encrypting ? ENCRYPTING : UNLOCKING,
        busy: false,
        failure: state.reason === "conversion" ? CONVERSION_FAILED : WRITE_FAILED,
      };
    case "unreadable":
      return null;
  }
};

// The height of the password control with a two-line message under it.
const PASSWORD_CONTROL_HEIGHT = "128px";

// The password field, the first of the form.
const focusPasswordField = (form: HTMLFormElement | null) => {
  form?.querySelector<HTMLInputElement>('input[name="password"]')?.focus();
};

/**
 * Puts the focus back on the password field once the form can be used again: after the vault's
 * opening, during which the field is disabled and loses the focus, ended in a failure; and after
 * a wrong password (`said` is what the field says).
 */
const useRefocus = (busy: boolean, said: string | null) => {
  const formRef = useRef<HTMLFormElement>(null);
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy) {
      focusPasswordField(formRef.current);
    }
    wasBusy.current = busy;
  }, [busy]);
  useEffect(() => {
    if (said !== null) {
      focusPasswordField(formRef.current);
    }
  }, [said]);
  return formRef;
};

const validateRequiredPassword = ({ value }: { value: string }): string | undefined =>
  validatePassword(value);

const validateNewPassword = ({ value }: { value: string }): PasswordFieldError | undefined =>
  validateStrongPassword(value);

const UnlockForm = ({
  view,
  onUnlock,
}: {
  view: FormView;
  onUnlock: (p: string) => Promise<void>;
}) => {
  const passwordCheck = usePasswordCheck();
  const formRef = useRefocus(view.busy, passwordCheck.error);
  const { handleAsyncAction } = useAsyncActionHandler();
  const form = useAppForm({
    defaultValues: { password: "" },
    onSubmit: async ({ value }) => {
      await handleAsyncAction(async () => passwordCheck.run(async () => onUnlock(value.password)));
    },
  });

  return (
    <form.AppForm>
      <form
        ref={formRef}
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
        style={{ width: "100%" }}
      >
        <form.AppField
          name="password"
          validators={{ onMount: validateRequiredPassword, onChange: validateRequiredPassword }}
        >
          {() => (
            <PasswordField
              // The screen is about this field alone: it has the focus when the screen appears.
              autoFocus
              check={passwordCheck}
              // Room for the two lines of a wait after wrong passwords, so the card does not grow
              // and move when the field says one.
              controlProps={{ minHeight: PASSWORD_CONTROL_HEIGHT }}
              data-testid="lock-screen-password"
              isDisabled={view.busy}
            />
          )}
        </form.AppField>
        <FormSubmitButton
          width="100%"
          marginTop="32px"
          isDisabled={view.busy}
          isLoading={view.busy}
          loadingText={view.busyText}
          size="lg"
        >
          Unlock
        </FormSubmitButton>
      </form>
    </form.AppForm>
  );
};

const ChooseForm = ({
  view,
  onChoose,
}: {
  view: FormView;
  onChoose: (p: string) => Promise<void>;
}) => {
  const formRef = useRefocus(view.busy, null);
  const { handleAsyncAction } = useAsyncActionHandler();
  const form = useAppForm({
    defaultValues: { password: "", confirm: "" },
    onSubmit: async ({ value }) => {
      if (value.password !== value.confirm) {
        return;
      }
      await handleAsyncAction(async () => onChoose(value.password));
    },
  });

  const validateConfirmation = ({ value }: { value: string }): string | undefined =>
    validatePassword(value, {
      required: "Confirmation is required",
      validate: val => form.getFieldValue("password") === val || "Your passwords do not match",
    });

  return (
    <form.AppForm>
      <form
        ref={formRef}
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
        style={{ width: "100%" }}
      >
        <form.AppField
          name="password"
          validators={{ onMount: validateNewPassword, onChange: validateNewPassword }}
        >
          {() => (
            <FormFieldControl>
              <PasswordInput
                autoFocus
                data-testid="lock-screen-new-password"
                isDisabled={view.busy}
                isStrengthCheckEnabled
                placeholder="Enter a password"
              />
              <FieldErrorMessage />
            </FormFieldControl>
          )}
        </form.AppField>
        <form.AppField
          name="confirm"
          validators={{
            onChangeListenTo: ["password"],
            onMount: validateConfirmation,
            onChange: validateConfirmation,
          }}
        >
          {() => (
            <FormFieldControl marginTop="24px">
              <PasswordInput
                data-testid="lock-screen-confirmation"
                isDisabled={view.busy}
                label="Confirm Password"
                placeholder="Confirm your password"
              />
              <FieldErrorMessage />
            </FormFieldControl>
          )}
        </form.AppField>
        <FormSubmitButton
          width="100%"
          marginTop="32px"
          isDisabled={view.busy}
          isLoading={view.busy}
          loadingText={view.busyText}
          size="lg"
        >
          Encrypt and open
        </FormSubmitButton>
      </form>
    </form.AppForm>
  );
};

/**
 * The screen the desktop app opens on while its wallet is locked, and on which an earlier
 * version's wallet is converted. It shows the vault's state and calls the handlers it is given;
 * it holds no key and reads no storage itself (vault.ts, VaultGate.tsx).
 */
export const LockScreen = ({
  state,
  onUnlock,
  onChoose,
  onOffboard,
  onTryAgain,
}: LockScreenProps) => {
  const view = formView(state);
  const storageUnreadable = state.status === "failed" && state.reason === "storage";
  const title =
    view === null
      ? storageUnreadable
        ? STORAGE_TITLE
        : UNREADABLE_TITLE
      : view.form === "choose"
        ? CHOOSE_TITLE
        : UNLOCK_TITLE;

  return (
    <Center
      minHeight="100vh"
      padding="60px"
      backgroundImage={BackgroundImage}
      backgroundSize="cover"
      data-testid="lock-screen"
    >
      <Box
        width="480px"
        data-testid="lock-screen-card"
        maxWidth="100%"
        background={colors.gray[800]}
        borderRadius="30px"
        boxShadow="0px 0px 30px rgba(0, 0, 0, 0.30)"
      >
        <VStack padding="40px" spacing="0">
          <MaroniLogo width="48px" height="48px" marginBottom="24px" />
          <Heading marginBottom="12px" textAlign="center" size="2xl">
            {title}
          </Heading>
          <Text marginBottom="32px" color={colors.gray[400]} textAlign="center">
            {view === null ? (storageUnreadable ? STORAGE_LINE : UNREADABLE_LINE) : view.line}
          </Text>

          {view?.failure !== null && view?.failure !== undefined && (
            <Text
              width="100%"
              marginBottom="24px"
              padding="12px 16px"
              color={colors.gray[300]}
              border="1px solid"
              borderColor={colors.orange}
              borderRadius="8px"
              role="alert"
            >
              {view.failure}
            </Text>
          )}

          {view?.form === "unlock" && <UnlockForm onUnlock={onUnlock} view={view} />}
          {view?.form === "choose" && <ChooseForm onChoose={onChoose} view={view} />}

          {view === null && (
            <VStack width="100%" spacing="16px">
              {storageUnreadable && (
                <Button width="100%" onClick={onTryAgain} size="lg">
                  Try again
                </Button>
              )}
              <Button width="100%" onClick={onOffboard} size="lg" variant="warning">
                Off-board
              </Button>
            </VStack>
          )}

          {view?.form === "unlock" && (
            <Flex alignItems="center" justifyContent="center" gap="4px" marginTop="24px">
              <Text color={colors.gray[400]} size="sm">
                Forgot your password?
              </Text>
              <Button onClick={onOffboard} size="sm" variant="ghost">
                Off-board
              </Button>
            </Flex>
          )}

          <AppVersion marginTop="24px" fontSize="13px" />
        </VStack>
      </Box>
    </Center>
  );
};

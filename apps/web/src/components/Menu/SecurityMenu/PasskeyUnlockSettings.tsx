import { Box, Button, Flex, Text } from "@maroni/components/ui";
import { type SecurityGroup, useAppForm, useFormSelector } from "@maroni/components";
import {
  PASSKEY_UNLOCK_KEY,
  hasPasskeyUnlock,
  isPasswordError,
  removePasskeyUnlock,
  unlocksWithPassword,
  useAppSelector,
  usePasswordCheck,
} from "@maroni/state";
import { useEffect, useRef, useState } from "react";

import { useColor } from "../../../styles/useColor";
import { hasFinePointer } from "../../../utils/finePointer";
import { loadPasskeyUnlock } from "../../../utils/loadPasskeyUnlock";
import { canUsePasskeys } from "../../../utils/passkeySupport";
import {
  WEB_PASSKEY_FACTS,
  WEB_PASSKEY_NEEDS_PASSWORD,
  WEB_PASSKEY_UNSUPPORTED,
  WEB_SECURITY_GROUP_TITLES,
} from "../../../utils/securityFacts";
import { PasswordInput } from "../../PasswordInput";

// Turning it off removes what this browser stores and tells the passkey manager, where the
// browser can; a website cannot make sure the passkey is deleted.
const PASSKEY_MANAGER_NOTE =
  "The passkey may stay in your passkey manager, where you can delete it.";

const UNAVAILABLE = "Passkey unlock isn't available right now. Try again later.";

/**
 * The step that turns passkey unlock on: the wallet password first, checked against the stored
 * wallet and counted as on the lock screen, then the browser's passkey prompt. This screen accepts
 * no passkey without the password, also in a tab left unlocked.
 */
const TurnOnForm = ({ onTurnedOn, onCancel }: { onTurnedOn: () => void; onCancel: () => void }) => {
  const color = useColor();
  const passwordCheck = usePasswordCheck();
  const [failure, setFailure] = useState<string | null>(null);
  const [focusField] = useState(hasFinePointer);

  const form = useAppForm({
    defaultValues: { password: "" },
    listeners: {
      onChange: () => setFailure(null),
    },
    onSubmit: async ({ value }) => {
      setFailure(null);
      let passkeyUnlock: Awaited<ReturnType<typeof loadPasskeyUnlock>>;
      try {
        passkeyUnlock = await loadPasskeyUnlock();
      } catch {
        setFailure(UNAVAILABLE);
        return;
      }
      try {
        await passwordCheck.run(async () => passkeyUnlock.turnOnPasskeyUnlock(value.password));
        onTurnedOn();
      } catch (error) {
        // A wrong password, or a wait, is said at the field.
        if (!isPasswordError(error)) {
          setFailure(passkeyUnlock.passkeySetupFailureMessage(error));
        }
      }
    },
  });
  const isSubmitting = useFormSelector(form.store, state => state.isSubmitting);

  return (
    <form.AppForm>
      <form
        style={{ width: "100%" }}
        aria-label="Turn on passkey unlock"
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <Flex flexDirection="column" gap="16px">
          <Text maxWidth="65ch" color="text.secondary" lineHeight="1.5" size="sm">
            Enter your password, then confirm with your fingerprint, face or device PIN.
          </Text>
          <PasswordInput
            autoFocus={focusField}
            check={passwordCheck}
            data-testid="passkey-unlock-password"
            inputName="password"
            label="Password"
            placeholder="Your password"
          />
          {/* Room for one line, so a message moves nothing and is announced. */}
          <Box minHeight="22px" role="alert">
            {failure !== null && (
              <Text color={color("red")} data-testid="passkey-unlock-error" size="sm">
                {failure}
              </Text>
            )}
          </Box>
          <Flex flexWrap="wrap" gap="8px">
            <form.FormSubmitButton
              loadingText="Waiting for your passkey…"
              size="lg"
              variant="primary"
            >
              Continue
            </form.FormSubmitButton>
            <Button isDisabled={isSubmitting} onClick={onCancel} size="lg" variant="ghost">
              Cancel
            </Button>
          </Flex>
        </Flex>
      </form>
    </form.AppForm>
  );
};

/**
 * The "Passkey unlock" part of the Security menu: whether it is on in this browser, what it does
 * and does not do, and the buttons that turn it on and off. The group is null where the wallet
 * offers no Lock Maroni, which turns it off, unless it is on and can be turned off here.
 */
export const usePasskeyUnlockGroup = ({ canLock }: { canLock: boolean }) => {
  const accounts = useAppSelector(state => state.accounts);
  const [isOn, setIsOn] = useState(hasPasskeyUnlock);
  const [isSupported, setIsSupported] = useState(canUsePasskeys);
  const [isTurningOn, setIsTurningOn] = useState(false);
  const [wasTurnedOff, setWasTurnedOff] = useState(false);
  // After the step closes, focus goes back to the button that is there now, never to the page.
  const [focusAfterStep, setFocusAfterStep] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // The browser can say in advance that its passkeys have no PRF. That they do is only known once
  // one is created.
  useEffect(() => {
    if (!canUsePasskeys()) {
      return undefined;
    }
    let active = true;
    loadPasskeyUnlock()
      .then(async passkeyUnlock => passkeyUnlock.isPasskeyUnlockSupported())
      .then(
        supported => {
          if (active && !supported) {
            setIsSupported(false);
          }
        },
        () => undefined
      );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (focusAfterStep) {
      toggleRef.current?.focus();
      setFocusAfterStep(false);
    }
  }, [focusAfterStep]);

  // Another tab can turn it on or off, or lock, while this panel is open; the panel follows, so
  // its status and the statements that depend on it stay true.
  useEffect(() => {
    const follow = (event: StorageEvent) => {
      if (event.key === null || event.key === PASSKEY_UNLOCK_KEY) {
        setIsOn(hasPasskeyUnlock());
      }
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, []);

  // No password needed: removing makes unlocking stricter, never easier. It works whether or not
  // the passkey still exists.
  const turnOff = () => {
    removePasskeyUnlock();
    setIsOn(hasPasskeyUnlock());
    setWasTurnedOff(true);
    setFocusAfterStep(true);
  };

  if (!canLock && !isOn) {
    return { isOn, group: null };
  }

  const title = WEB_SECURITY_GROUP_TITLES.passkey;
  const status = (
    <Text data-testid="passkey-unlock-status" fontWeight="600" role="status" size="md">
      {isOn ? "On in this browser" : "Off"}
    </Text>
  );
  const note = (
    <Text width="full" maxWidth="65ch" color="text.secondary" lineHeight="1.5" size="sm">
      {PASSKEY_MANAGER_NOTE}
    </Text>
  );

  let group: SecurityGroup;
  if (isOn) {
    group = {
      title,
      facts: WEB_PASSKEY_FACTS,
      status,
      actions: (
        <>
          <Button ref={toggleRef} onClick={turnOff} size="lg" variant="tertiary">
            Turn off passkey unlock
          </Button>
          {note}
        </>
      ),
    };
  } else if (!unlocksWithPassword(accounts)) {
    group = { title, facts: [WEB_PASSKEY_NEEDS_PASSWORD] };
  } else if (!isSupported) {
    group = { title, facts: [WEB_PASSKEY_UNSUPPORTED] };
  } else {
    group = {
      title,
      facts: WEB_PASSKEY_FACTS,
      status,
      actions: isTurningOn ? (
        <TurnOnForm
          onCancel={() => {
            setIsTurningOn(false);
            setFocusAfterStep(true);
          }}
          onTurnedOn={() => {
            setIsTurningOn(false);
            setWasTurnedOff(false);
            setIsOn(hasPasskeyUnlock());
            setFocusAfterStep(true);
          }}
        />
      ) : (
        <>
          <Button ref={toggleRef} onClick={() => setIsTurningOn(true)} size="lg" variant="tertiary">
            Turn on passkey unlock
          </Button>
          {wasTurnedOff && note}
        </>
      ),
    };
  }
  return { isOn, group };
};

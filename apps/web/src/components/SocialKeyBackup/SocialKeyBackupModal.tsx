import {
  Box,
  Button,
  Flex,
  type FlexProps,
  Heading,
  ModalBody,
  ModalContent,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { type SocialAccount, withTimeout } from "@maroni/core";
import type { forIDP } from "@maroni/social-auth";
import {
  useHandleSession,
  useRefreshSignInIdentity,
  useSetSocialAccountBackedUp,
} from "@maroni/state";
import { formatPkh, getPublicKeyPairFromSk } from "@maroni/tezos";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import {
  AlertIcon,
  CheckIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  UnlinkIcon,
} from "./icons";
import { getProviderCopy } from "./providers";
import styles from "./SocialKeyBackup.module.css";
import { useBackupColors } from "./useBackupColors";
import {
  EnvelopeIcon,
  FacebookIcon,
  GoogleIcon,
  RedditIcon,
  TwitterIcon,
} from "../../assets/icons";
import { AccountTileWrapper } from "../AccountTile";
import { AccountTileIcon } from "../AccountTile/AccountTileIcon";
import { ModalBackButton } from "../BackButton";
import { ModalCloseButton } from "../CloseButton";

/** How long the key stays readable after "Reveal key": long enough to copy it onto paper. */
export const REVEAL_TIMEOUT_MS = 60_000;
/** Twice the onboarding limit: re-confirming with 2FA in the provider window can take a while. */
export const SIGN_IN_TIMEOUT_MS = 120_000;
/** Same as the seed phrase copy button. */
export const CLIPBOARD_CLEAR_MS = 30_000;
const COPIED_LABEL_MS = 2_000;
const SIGN_IN_TIMED_OUT = "Social sign-in timed out";

// Shown blurred in place of the key while it is hidden, so the real key is in the DOM only
// while the user has chosen to read it.
const DECOY = "Rk8wQetY3nVbpL6sHdXm2cJfaZ9gUoNq4hWiCe7rTyBv5uKjGs1xMwEa3Lp9";

const groupsOf6 = (value: string) => value.match(/.{1,6}/g) ?? [];

type Step = "intro" | "checking" | "mismatch" | "reveal" | "done";
type SignInProblem = "blocked" | "closed" | "timedOut" | "failed";

const stageOf = (step: Step) => (step === "intro" ? 1 : step === "done" ? 3 : 2);

// Social sign-in (Torus) is large, so it is loaded when this modal opens rather than with the app.
// Once loaded, the click handler calls it synchronously so the provider window opens inside the
// user's gesture.
let loadedForIDP: typeof forIDP | undefined;
const loadSocialAuth = async () => {
  const socialAuth = await import("@maroni/social-auth");
  loadedForIDP = socialAuth.forIDP;
  return socialAuth.forIDP;
};

let clipboardClearTimer: ReturnType<typeof setTimeout> | undefined;

// Clearing has to outlive the modal: the user may finish right after copying.
const scheduleClipboardClear = () => {
  clearTimeout(clipboardClearTimer);
  clipboardClearTimer = setTimeout(() => {
    clipboardClearTimer = undefined;
    // Rejected when the page has no focus at that moment; nothing more can be done then.
    navigator.clipboard.writeText("").catch(() => {});
  }, CLIPBOARD_CLEAR_MS);
};

const classifySignInError = (error: unknown): SignInProblem => {
  const message = error instanceof Error ? error.message : "";
  if (message === SIGN_IN_TIMED_OUT) {
    return "timedOut";
  }
  if (/block/i.test(message)) {
    return "blocked";
  }
  return /clos/i.test(message) ? "closed" : "failed";
};

type SocialKeyBackupModalProps = {
  account: SocialAccount;
};

/**
 * Lets the owner of a social account read its secret key after signing in again, so that the
 * account no longer depends on the sign-in provider.
 *
 * The key lives only in this component's state during the reveal step. It is never dispatched,
 * persisted, logged, reported or put into an attribute, and it is in the DOM only while revealed.
 * Finish, back, close, unmount and the end of the wallet session drop it.
 */
export const SocialKeyBackupModal = ({ account }: SocialKeyBackupModalProps) => {
  const colors = useBackupColors();
  const { goBack, onClose, hasPrevious } = useDynamicModalContext();
  const setBackedUp = useSetSocialAccountBackedUp();
  const provider = getProviderCopy(account.idp);
  const refreshSignInIdentity = useRefreshSignInIdentity();
  const identity = account.signInIdentity;
  const errorId = useId();
  const { isSessionActive } = useHandleSession();

  const [step, setStep] = useState<Step>("intro");
  const [hasMoved, setHasMoved] = useState(false);
  const [problem, setProblem] = useState<SignInProblem | null>(null);
  const [secretKey, setSecretKey] = useState<string | null>(null);
  const [signedInAs, setSignedInAs] = useState<string | undefined>();
  const [isRevealed, setIsRevealed] = useState(false);
  const [copyResult, setCopyResult] = useState<"copied" | "failed" | null>(null);
  const [hasSeenKey, setHasSeenKey] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [finishError, setFinishError] = useState<"unseen" | "unsaved" | null>(null);

  const attempt = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const savedRef = useRef<HTMLInputElement>(null);
  const wasSessionActive = useRef(isSessionActive);

  const goTo = (next: Step) => {
    setHasMoved(true);
    setStep(next);
  };

  // Load sign-in while the user reads the intro. Late sign-in results after close are ignored.
  useEffect(() => {
    loadSocialAuth().catch(() => {});
    const attempts = attempt;
    return () => {
      attempts.current++;
    };
  }, []);

  // Lock and session expiry reload the page today, which discards the key with everything else.
  // The modal provider sits above the session switch, so if the session ever ends without a
  // reload, drop the key here too.
  useEffect(() => {
    if (wasSessionActive.current && !isSessionActive) {
      attempt.current++;
      setSecretKey(null);
      setIsRevealed(false);
      setProblem(null);
      setHasMoved(true);
      setStep("intro");
    }
    wasSessionActive.current = isSessionActive;
  }, [isSessionActive]);

  // On each step change, move focus to the step's heading so it is announced and focus is not
  // left on a button that no longer exists. A failed sign-in returns focus to Continue instead.
  useEffect(() => {
    if (!hasMoved) {
      return;
    }
    if (step === "intro") {
      continueRef.current?.focus();
    } else {
      headingRef.current?.focus();
    }
  }, [step, hasMoved]);

  // Hide the key after a minute and whenever the tab is hidden.
  useEffect(() => {
    if (!isRevealed) {
      return;
    }
    const timer = setTimeout(() => setIsRevealed(false), REVEAL_TIMEOUT_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        setIsRevealed(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isRevealed]);

  useEffect(() => {
    if (copyResult !== "copied") {
      return;
    }
    const timer = setTimeout(() => setCopyResult(null), COPIED_LABEL_MS);
    return () => clearTimeout(timer);
  }, [copyResult]);

  // Called straight from the click so the provider window opens with the user's gesture.
  const signIn = async () => {
    const current = ++attempt.current;
    setProblem(null);
    const getForIDP = loadedForIDP;
    const credentials = withTimeout(
      getForIDP
        ? () => getForIDP(account.idp).getCredentials()
        : async () => (await loadSocialAuth())(account.idp).getCredentials(),
      SIGN_IN_TIMEOUT_MS,
      SIGN_IN_TIMED_OUT
    );
    goTo("checking");
    try {
      const { secretKey, email, name } = await credentials;
      const { pkh } = await getPublicKeyPairFromSk(secretKey);
      if (current !== attempt.current) {
        return;
      }
      setSignedInAs(email || name || undefined);
      refreshSignInIdentity(account, { pkh, email, name });
      if (pkh !== account.address.pkh) {
        goTo("mismatch");
        return;
      }
      setSecretKey(secretKey);
      goTo("reveal");
    } catch (error) {
      // Not reported anywhere on purpose: provider errors can carry payloads.
      if (current === attempt.current) {
        setProblem(classifySignInError(error));
        goTo("intro");
      }
    }
  };

  // Leaves a sign-in that is taking too long; its result, if it still arrives, is ignored.
  const cancelSignIn = () => {
    attempt.current++;
    setProblem(null);
    goTo("intro");
  };

  const toggleReveal = () => {
    setIsRevealed(value => !value);
    setHasSeenKey(true);
    setCopyResult(null);
  };

  const copyKey = async () => {
    if (secretKey === null) {
      return;
    }
    try {
      await navigator.clipboard.writeText(secretKey);
      setCopyResult("copied");
      setHasSeenKey(true);
      scheduleClipboardClear();
    } catch {
      setCopyResult("failed");
    }
  };

  const finish = () => {
    if (!hasSeenKey) {
      setFinishError("unseen");
      return;
    }
    if (!isSaved) {
      setFinishError("unsaved");
      savedRef.current?.focus();
      return;
    }
    setBackedUp(account.address.pkh);
    setSecretKey(null);
    setIsRevealed(false);
    goTo("done");
  };

  const leave = () => (hasPrevious ? goBack() : onClose());

  const stage = stageOf(step);
  const stepClass = hasMoved ? styles["step"] : undefined;

  const keyStatus =
    copyResult === "failed"
      ? "Your browser blocked copying. Reveal the key and copy it by hand."
      : copyResult === "copied"
        ? "Copied. Paste it into your password manager."
        : isRevealed
          ? "Hides again after 1 minute."
          : "Make sure no one can see your screen.";

  const errorText =
    finishError === "unseen" && !hasSeenKey
      ? "Reveal or copy the key before you finish."
      : finishError === "unsaved" && !isSaved
        ? "Tick the box once the key is saved."
        : null;

  return (
    <ModalContent>
      <ModalHeader marginBottom="20px">
        <ModalBackButton />
        <ModalCloseButton />
        <Heading size="xl">Back up secret key</Heading>
      </ModalHeader>
      <ModalBody gap="20px">
        <Box
          display="grid"
          gap="6px"
          gridTemplateColumns="repeat(3, minmax(0, 1fr))"
          aria-label={`Step ${stage} of 3`}
          role="img"
        >
          {[1, 2, 3].map(segment => (
            <Box
              key={segment}
              className={styles["segment"]}
              height="4px"
              background={segment <= stage ? colors.accent : colors.border}
              borderRadius="full"
            />
          ))}
        </Box>

        {step === "intro" && (
          <Step key="intro" className={stepClass}>
            <AccountSummary account={account} />
            <Heading
              ref={headingRef}
              className={styles["balance"]}
              fontSize="24px"
              lineHeight="1.2"
              letterSpacing="-0.01em"
              tabIndex={-1}
            >
              Keep a copy that doesn't depend on {provider.name}
            </Heading>
            <Flex flexDirection="column" gap="16px">
              <Point icon=<UnlinkIcon /> title={`Works without ${provider.name}`}>
                The key opens this account in Maroni or any Tezos wallet, even if your{" "}
                {provider.account} is deleted, suspended or locked.
              </Point>
              <Point icon=<ShieldAlertIcon /> title="Keep it private" tone="amber">
                Anyone who sees the key can move the funds, and the key can't be changed later.
                Maroni will never ask you for it.
              </Point>
            </Flex>
            <Flex flexDirection="column" gap="10px" marginTop="auto">
              {problem && (
                <Flex
                  alignItems="flex-start"
                  gap="8px"
                  color={colors.error}
                  fontSize="13px"
                  fontWeight="500"
                  role="alert"
                >
                  <Box flexShrink={0} marginTop="1px">
                    <AlertIcon size={16} />
                  </Box>
                  {problem === "blocked"
                    ? `Your browser blocked the ${provider.name} window. Allow pop-ups for Maroni, then try again.`
                    : problem === "timedOut"
                      ? `${provider.signIn} didn't finish in time. If no ${provider.name} window opened, allow pop-ups for Maroni, then try again.`
                      : problem === "closed"
                        ? `${provider.signIn} was closed. Try again when you're ready.`
                        : `${provider.signIn} didn't finish. Try again when you're ready.`}
                </Flex>
              )}
              <Button
                ref={continueRef}
                className={`${styles["press"]} ${styles["focusRing"]}`}
                width="full"
                onClick={signIn}
                variant="primary"
              >
                <ProviderLogo idp={account.idp} />
                Continue with {provider.name}
              </Button>
              <Text color={colors.muted} textAlign="center" lineHeight="1.45" size="sm">
                {provider.window} opens. Choose{" "}
                {identity
                  ? `${identity}, the account that opened this wallet.`
                  : `the ${provider.account} that opened this wallet.`}
              </Text>
            </Flex>
          </Step>
        )}

        {step === "checking" && (
          <Step
            key="checking"
            className={stepClass}
            alignItems="center"
            justifyContent="center"
            paddingY="48px"
            textAlign="center"
          >
            <Box className={styles["spinner"]} color={colors.accent} aria-hidden="true">
              <svg
                width="40"
                height="40"
                fill="none"
                strokeLinecap="round"
                strokeWidth="2.5"
                viewBox="0 0 24 24"
              >
                <circle cx="12" cy="12" r="9" stroke={colors.border} />
                <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" />
              </svg>
            </Box>
            <Flex flexDirection="column" gap="6px">
              <Heading ref={headingRef} role="status" size="lg" tabIndex={-1}>
                Checking your sign-in
              </Heading>
              <Text color={colors.muted} size="sm">
                Making sure it opens{" "}
                <Text as="span" className={styles["mono"]}>
                  {formatPkh(account.address.pkh)}
                </Text>
              </Text>
              <Text color={colors.muted} lineHeight="1.45" size="sm">
                Finish in the {provider.name} window. Don't see one? Your browser may have blocked
                it.
              </Text>
            </Flex>
            <Button
              className={`${styles["press"]} ${styles["focusRing"]}`}
              minHeight="44px"
              padding="0 16px"
              color={colors.muted}
              fontSize="14px"
              fontWeight="600"
              onClick={cancelSignIn}
              variant="unstyled"
            >
              Cancel
            </Button>
          </Step>
        )}

        {step === "mismatch" && (
          <Step key="mismatch" className={stepClass}>
            <Flex
              alignItems="center"
              flexDirection="column"
              gap="14px"
              paddingTop="12px"
              textAlign="center"
              role="alert"
            >
              <Flex
                alignItems="center"
                justifyContent="center"
                width="56px"
                height="56px"
                color={colors.amberIcon}
                background={colors.amberBg}
                borderRadius="full"
              >
                <AlertIcon size={26} />
              </Flex>
              <Heading
                ref={headingRef}
                className={styles["balance"]}
                fontSize="22px"
                lineHeight="1.25"
                tabIndex={-1}
              >
                That's a different {provider.account}
              </Heading>
              <Text maxWidth="380px" color={colors.muted} overflowWrap="anywhere" size="sm">
                {signedInAs ? `You signed in as ${signedInAs}. ` : ""}
                {identity === account.label ? "This account" : account.label} was opened with{" "}
                {identity ?? `another ${provider.account}`}, so its key stays hidden.
              </Text>
            </Flex>
            <Flex
              flexDirection="column"
              gap="4px"
              padding="16px"
              background={colors.chip}
              borderRadius="16px"
            >
              <Text fontWeight="600" size="sm">
                How to fix it
              </Text>
              <Text color={colors.muted} lineHeight="1.45" overflowWrap="anywhere" size="sm">
                {account.idp === "google"
                  ? "In the Google window, choose Use another account, then "
                  : `In the ${provider.name} window, switch to `}
                {identity ?? `the ${provider.account} that opened ${account.label}`}. Nothing was
                changed in your wallet.
              </Text>
            </Flex>
            <Flex flexDirection="column" gap="10px" marginTop="auto">
              <Button
                className={`${styles["press"]} ${styles["focusRing"]}`}
                width="full"
                onClick={signIn}
                variant="primary"
              >
                Try again with {provider.name}
              </Button>
              <Button
                className={`${styles["press"]} ${styles["focusRing"]}`}
                width="full"
                onClick={leave}
                borderWidth="1.5px"
                borderColor={colors.border}
                variant="outline"
              >
                Go back
              </Button>
            </Flex>
          </Step>
        )}

        {step === "reveal" && secretKey !== null && (
          <Step key="reveal" className={stepClass} gap="18px">
            <Flex alignItems="center" gap="8px" color={colors.greenIcon}>
              <Box flexShrink={0}>
                <CheckIcon size={16} />
              </Box>
              <Heading
                ref={headingRef}
                color={colors.greenText}
                fontSize="13px"
                fontWeight="500"
                lineHeight="1.4"
                overflowWrap="anywhere"
                tabIndex={-1}
              >
                {signedInAs ? `Signed in as ${signedInAs}. ` : "Signed in. "}It matches this
                account.
              </Heading>
            </Flex>

            <Flex
              flexDirection="column"
              gap="14px"
              padding="18px"
              border="1.5px solid"
              borderColor={colors.border}
              borderRadius="22px"
            >
              <Text color={colors.muted} fontWeight="600" overflowWrap="anywhere" size="sm">
                Secret key for {account.label}
              </Text>
              <Box
                className={styles["mono"]}
                minHeight="48px"
                color={colors.text}
                fontSize="15px"
                lineHeight="1.6"
                data-maroni-private
              >
                {isRevealed ? (
                  <Box className={styles["keyReveal"]}>
                    {groupsOf6(secretKey).map((group, index) => (
                      <span key={index} className={styles["keyGroup"]}>
                        {group}
                      </span>
                    ))}
                  </Box>
                ) : (
                  <>
                    <Box className={styles["decoy"]} aria-hidden="true">
                      {groupsOf6(DECOY.slice(0, secretKey.length)).map((group, index) => (
                        <span key={index} className={styles["keyGroup"]}>
                          {group}
                        </span>
                      ))}
                    </Box>
                    <span className={styles["visuallyHidden"]}>Key hidden</span>
                  </>
                )}
              </Box>
              <Box display="grid" gap="10px" gridTemplateColumns="repeat(2, minmax(0, 1fr))">
                <Button
                  className={`${styles["press"]} ${styles["focusRing"]}`}
                  gap="8px"
                  aria-pressed={isRevealed}
                  onClick={toggleReveal}
                  size="md"
                  borderWidth="1.5px"
                  borderColor={colors.border}
                  variant="outline"
                >
                  <IconSwap
                    first=<EyeIcon size={16} />
                    second=<EyeOffIcon size={16} />
                    showSecond={isRevealed}
                  />
                  {isRevealed ? "Hide key" : "Reveal key"}
                </Button>
                <Button
                  className={`${styles["press"]} ${styles["focusRing"]}`}
                  gap="8px"
                  onClick={copyKey}
                  size="md"
                  borderWidth="1.5px"
                  borderColor={colors.border}
                  variant="outline"
                >
                  <IconSwap
                    first=<CopyIcon size={16} />
                    second=<CheckIcon size={16} />
                    showSecond={copyResult === "copied"}
                  />
                  {copyResult === "copied"
                    ? "Copied"
                    : copyResult === "failed"
                      ? "Couldn't copy"
                      : "Copy key"}
                </Button>
              </Box>
              <Text
                height="38px"
                color={copyResult === "failed" ? colors.error : colors.muted}
                fontSize="13px"
                lineHeight="1.45"
                textAlign="center"
                role="status"
              >
                {keyStatus}
              </Text>
            </Flex>

            <Box
              display="grid"
              gap="10px"
              gridTemplateColumns={{ base: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" }}
            >
              <Placement tone="green" title="Good places">
                A password manager, or paper kept somewhere safe.
              </Placement>
              <Placement tone="amber" title="Bad places">
                Screenshots, email, chat, or notes that sync.
              </Placement>
            </Box>

            <Flex flexDirection="column" gap="12px" marginTop="auto">
              <Flex
                as="label"
                alignItems="center"
                gap="12px"
                minHeight="44px"
                fontSize="14px"
                fontWeight="500"
                cursor="pointer"
              >
                <input
                  ref={savedRef}
                  className={styles["focusRing"]}
                  style={{
                    width: 22,
                    height: 22,
                    margin: 0,
                    flex: "none",
                    accentColor: colors.accent,
                    colorScheme: colors.scheme,
                  }}
                  aria-describedby={errorText ? errorId : undefined}
                  aria-invalid={finishError === "unsaved" && !isSaved}
                  checked={isSaved}
                  onChange={event => setIsSaved(event.target.checked)}
                  type="checkbox"
                />
                I saved the key somewhere only I can reach
              </Flex>
              {errorText && (
                <Flex
                  id={errorId}
                  alignItems="center"
                  gap="8px"
                  color={colors.error}
                  fontSize="13px"
                  fontWeight="500"
                  role="alert"
                >
                  <Box flexShrink={0}>
                    <AlertIcon size={16} />
                  </Box>
                  {errorText}
                </Flex>
              )}
              <Button
                className={`${styles["press"]} ${styles["focusRing"]}`}
                width="full"
                onClick={finish}
                variant="primary"
              >
                Finish backup
              </Button>
            </Flex>
          </Step>
        )}

        {step === "done" && (
          <Step key="done" className={stepClass}>
            <Flex
              alignItems="center"
              flexDirection="column"
              gap="14px"
              paddingTop="20px"
              textAlign="center"
            >
              <Flex
                className={styles["pop"]}
                alignItems="center"
                justifyContent="center"
                width="72px"
                height="72px"
                color={colors.greenIcon}
                background={colors.greenBg}
                borderRadius="full"
              >
                <ShieldCheckIcon size={34} />
              </Flex>
              <Heading ref={headingRef} className={styles["balance"]} fontSize="24px" tabIndex={-1}>
                Key backed up
              </Heading>
              <Text maxWidth="340px" color={colors.muted} overflowWrap="anywhere" size="sm">
                {account.label} no longer depends on {provider.name} alone. You still sign in with{" "}
                {provider.name} day to day.
              </Text>
            </Flex>
            <Flex
              flexDirection="column"
              gap="6px"
              padding="18px"
              border="1.5px solid"
              borderColor={colors.border}
              borderRadius="22px"
            >
              <Text fontWeight="600" size="sm">
                Check your backup
              </Text>
              <Text color={colors.muted} lineHeight="1.5" size="sm">
                In a private window, open Maroni, choose I already have a wallet, then Secret key,
                and enter the key. This address should appear:
              </Text>
              <Text className={styles["mono"]} overflowWrap="anywhere" fontSize="13px">
                {account.address.pkh}
              </Text>
            </Flex>
            <Button
              className={`${styles["press"]} ${styles["focusRing"]}`}
              width="full"
              marginTop="auto"
              onClick={leave}
              variant="primary"
            >
              Done
            </Button>
          </Step>
        )}
      </ModalBody>
    </ModalContent>
  );
};

const Step = ({ children, ...props }: FlexProps) => (
  <Flex flexDirection="column" flex="1" gap="20px" {...props}>
    {children}
  </Flex>
);

const IconSwap = ({
  first,
  second,
  showSecond,
}: {
  first: ReactNode;
  second: ReactNode;
  showSecond: boolean;
}) => (
  <span className={styles["swap"]} aria-hidden="true">
    <span className={styles["swapIcon"]} data-shown={!showSecond}>
      {first}
    </span>
    <span className={styles["swapIcon"]} data-shown={showSecond}>
      {second}
    </span>
  </span>
);

const AccountSummary = ({ account }: { account: SocialAccount }) => {
  const colors = useBackupColors();
  const provider = account.idp === "email" ? "Email sign-in" : getProviderCopy(account.idp).name;

  return (
    <Flex
      alignItems="center"
      gap="12px"
      padding="12px 14px"
      background={colors.chip}
      borderRadius="22px"
    >
      <AccountTileWrapper flexShrink={0}>
        <AccountTileIcon account={account} />
      </AccountTileWrapper>
      <Flex flex="1" flexDirection="column" gap="2px" minWidth={0}>
        <Text fontWeight="600" overflowWrap="anywhere" size="md">
          {account.label}
        </Text>
        <Text color={colors.muted} size="sm">
          {provider} ·{" "}
          <Text as="span" className={styles["mono"]} fontSize="12px">
            {formatPkh(account.address.pkh)}
          </Text>
        </Text>
      </Flex>
    </Flex>
  );
};

const Point = ({
  icon,
  title,
  tone,
  children,
}: {
  icon: ReactNode;
  title: string;
  tone?: "amber";
  children: ReactNode;
}) => {
  const colors = useBackupColors();

  return (
    <Flex gap="12px">
      <Flex
        alignItems="center"
        justifyContent="center"
        flexShrink={0}
        width="36px"
        height="36px"
        color={tone === "amber" ? colors.amberIcon : colors.text}
        background={tone === "amber" ? colors.amberBg : colors.chip}
        borderRadius="full"
      >
        {icon}
      </Flex>
      <Flex flexDirection="column" gap="2px">
        <Text fontWeight="600" size="sm">
          {title}
        </Text>
        <Text color={colors.muted} fontSize="13px" lineHeight="1.45">
          {children}
        </Text>
      </Flex>
    </Flex>
  );
};

const Placement = ({
  tone,
  title,
  children,
}: {
  tone: "green" | "amber";
  title: string;
  children: ReactNode;
}) => {
  const colors = useBackupColors();
  const text = tone === "green" ? colors.greenText : colors.amberText;

  return (
    <Flex
      flexDirection="column"
      gap="4px"
      padding="14px"
      background={tone === "green" ? colors.greenBg : colors.amberBg}
      borderRadius="16px"
    >
      <Text color={text} fontSize="13px" fontWeight="600">
        {title}
      </Text>
      <Text color={text} fontSize="13px" lineHeight="1.45">
        {children}
      </Text>
    </Flex>
  );
};

const ProviderLogo = ({ idp }: { idp: SocialAccount["idp"] }) => {
  const logo = (() => {
    switch (idp) {
      case "google":
        return <GoogleIcon width="14px" height="14px" />;
      case "facebook":
        return <FacebookIcon width="14px" height="14px" />;
      case "twitter":
        return <TwitterIcon width="12px" height="12px" fill="black" />;
      case "reddit":
        return <RedditIcon width="14px" height="14px" />;
      case "email":
        return <EnvelopeIcon width="14px" height="14px" color="black" />;
      case "apple":
        return null;
    }
  })();

  return (
    <Flex
      alignItems="center"
      justifyContent="center"
      flexShrink={0}
      width="24px"
      height="24px"
      background="white"
      borderRadius="full"
      aria-hidden="true"
    >
      {logo}
    </Flex>
  );
};

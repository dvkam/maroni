import {
  DECRYPTION_ERROR,
  createAttemptLimiter,
  createKeyValueAttemptStorage,
} from "@maroni/crypto";
import { withPasswordAttempt } from "@maroni/state";
import { CustomError } from "@maroni/utils";

import { useOffboardingModal } from "../../../src/components/Offboarding/useOffboardingModal";
import { LockScreen, type LockScreenState } from "../../../src/vault/LockScreen";
import { defineEntry } from "../../entry";

// Every password is wrong here, and it is told at once: the attempt is counted as the app counts
// it (withPasswordAttempt), with no key derivation. A running wait refuses it before that.
const wrongPassword = async () =>
  withPasswordAttempt(async () => Promise.reject(new CustomError(DECRYPTION_ERROR)));

// In the app the page reloads; the gallery records the choice instead, for its test.
const recordTryAgain = () => {
  document.documentElement.dataset["lockScreenTriedAgain"] = "true";
};

// The screen with the Off-board dialog it opens, as VaultGate shows it.
const GalleryLockScreen = ({ state }: { state: LockScreenState }) => {
  const offboarding = useOffboardingModal();
  return (
    <>
      <LockScreen
        onChoose={async () => {}}
        onOffboard={offboarding.onOpen}
        onTryAgain={recordTryAgain}
        onUnlock={wrongPassword}
        state={state}
      />
      {offboarding.modalElement}
    </>
  );
};

const screenOf = (state: LockScreenState) => () => <GalleryLockScreen state={state} />;

// Three wrong passwords in a row, as the app records them: a one-minute wait is running.
const runningWait = async () => {
  const limiter = createAttemptLimiter(createKeyValueAttemptStorage(localStorage));
  for (let attempt = 0; attempt < 3; attempt++) {
    await limiter.recordResult(false, Date.now());
  }
};

// The screen the desktop app opens on while its wallet is locked, in each of its states. It fills
// the window, as the welcome screen does.
export default defineEntry({
  opens: "screen",
  cataloged: true,
  states: {
    locked: {
      texts: ["Unlock Maroni", "Enter your password to open your wallet.", "Forgot your password?"],
      render: screenOf({ status: "locked", notice: null }),
    },
    restored: {
      texts: ["Unlock Maroni", "Your backup is restored. Unlock it with its password."],
      render: screenOf({ status: "locked", notice: "restored" }),
    },
    // Locked after 15 minutes without use, and when the computer slept or its screen locked.
    idle: {
      texts: ["Unlock Maroni", "Maroni locked after 15 minutes without use."],
      render: screenOf({ status: "locked", notice: "idle" }),
    },
    system: {
      texts: ["Unlock Maroni", "Maroni locked when your computer went to sleep or was locked."],
      render: screenOf({ status: "locked", notice: "system" }),
    },
    unlocking: {
      texts: ["Unlock Maroni", "Unlocking…"],
      render: screenOf({ status: "opening", form: "unlock", encrypting: false, notice: null }),
    },
    // A wait after wrong passwords: the spec submits a password and sees it refused at the field.
    "wrong-password-wait": {
      texts: ["Unlock Maroni"],
      setup: runningWait,
      render: screenOf({ status: "locked", notice: null }),
    },
    earlier: {
      texts: [
        "Unlock Maroni",
        "Maroni now encrypts your whole wallet on this computer. Enter your password to encrypt it and open it.",
      ],
      render: screenOf({ status: "earlier", hasPassword: true }),
    },
    "earlier-encrypting": {
      texts: ["Encrypting your wallet…"],
      render: screenOf({ status: "opening", form: "unlock", encrypting: true, notice: null }),
    },
    "earlier-no-password": {
      texts: [
        "Choose a password",
        "Maroni now encrypts your whole wallet on this computer and opens it with a password. Your wallet has no password yet because it has only Ledger or social accounts.",
        "Encrypt and open",
      ],
      render: screenOf({ status: "earlier", hasPassword: false }),
    },
    // The encryption of an earlier wallet failed: the retry says it goes on encrypting.
    "failed-conversion": {
      texts: [
        "Maroni couldn't encrypt your wallet. Nothing was removed. Try again.",
        "Maroni now encrypts your whole wallet on this computer. Enter your password to encrypt it and open it.",
      ],
      render: screenOf({
        status: "failed",
        reason: "conversion",
        form: "unlock",
        encrypting: true,
      }),
    },
    "failed-storage": {
      texts: [
        "Maroni couldn't write your wallet to this computer's storage. Nothing was removed. Try again.",
      ],
      render: screenOf({ status: "failed", reason: "storage", form: "unlock", encrypting: false }),
    },
    "failed-storage-unread": {
      texts: ["Maroni can't read this wallet right now", "Try again"],
      render: screenOf({ status: "failed", reason: "storage", form: null, encrypting: false }),
    },
    "failed-unreadable-record": {
      texts: ["Maroni can't open this wallet"],
      render: screenOf({ status: "failed", reason: "unreadableRecord" }),
    },
    unreadable: {
      texts: [
        "Maroni can't open this wallet",
        "The wallet stored on this computer can't be read. To start again, off-board, then restore your backup file or import your seed phrases.",
      ],
      render: screenOf({ status: "unreadable" }),
    },
  },
});

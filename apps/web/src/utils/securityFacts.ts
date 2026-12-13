import {
  IDLE_LOCK_MS,
  LEDGER_KEYS,
  LIMIT_IS_ONLY_IN_THE_APP,
  NO_COPY_ONLINE,
  NO_RECOVERY,
  OLDER_BACKUPS,
  PASSWORD_AND_COPY,
  PASSWORD_CHANGE,
  PASSWORD_STAYS_WITH_YOU,
  SECRETS_ENCRYPTED,
  SECURITY_GROUP_TITLES,
  SEED_PHRASE_NEEDS_NO_PASSWORD,
  SIGNING_ASKS,
  SOCIAL_KEYS,
  type SecurityFact,
  WRONG_PASSWORD_WAITS,
  formatDuration,
  noPasswordReset,
  waitCoversEveryPrompt,
} from "@maroni/state";

/**
 * What the Security menu says about this browser, where the web app differs from the desktop app.
 *
 * Each statement rests on code: the encrypted layout and what it leaves readable
 * (packages/state/src/persistence/webLayout.ts, cryptoEnvelope.ts, utils/localEncryptionKey.ts),
 * the query cache and its encryption (./queryCache.ts, ../providers/ReactQueryProvider.tsx,
 * packages/state/src/persistence/queryCacheCodec.ts), the session and the idle lock
 * (./sessionExpiry.ts, packages/state/src/session/idleLock.ts), locking
 * (./lockWallet.ts), the wrong-password count in localStorage
 * (packages/state/src/utils/passwordAttempts.ts), backup files
 * (packages/state/src/hooks/backup.ts, hooks/session.ts) and passkey unlock
 * (packages/state/src/utils/passkeyUnlock.ts, packages/crypto/src/vault/passkeyUnlock.ts).
 * Change them together.
 *
 * `passkeyUnlock` says whether passkey unlock is on in this browser. Every statement is true in
 * both states; the ones it changes are written for each.
 */

const IDLE = formatDuration(IDLE_LOCK_MS);

/** Whether passkey unlock is on in this browser. */
export type PasskeyUnlockState = { readonly passkeyUnlock: boolean };

export const WEB_STORAGE_TITLE = "How your wallet is stored in this browser";

export const webStorageFacts = ({ passkeyUnlock }: PasskeyUnlockState): readonly SecurityFact[] => [
  SECRETS_ENCRYPTED,
  {
    title: "The rest of your wallet is encrypted too",
    text: `Your accounts, contacts, networks, multisig accounts, batches, batch templates and app connections are encrypted with a random key. That key is stored locked with the secret of your wallet's first account, so it opens only when you unlock.${passkeyUnlock ? " With passkey unlock on, a second copy is stored locked with your passkey." : ""}`,
  },
  {
    title: "A few things stay readable",
    text: `Your first account's address and name stay readable so the lock screen can show them, and so do the count of wrong passwords and the time Maroni was last used.${passkeyUnlock ? " So do your passkey's ID and the random value Maroni asks it with." : ""} Beacon and WalletConnect also keep records of your connected apps in this browser, without this encryption.`,
  },
  {
    title: "Balances and history are cached while a tab is unlocked",
    text: "Maroni caches balances, tokens and history in this browser, encrypted with the same key as the rest of your wallet. An unlocked tab keeps that key in its session storage, so anyone with access to this browser while a tab is unlocked can read the cache.",
  },
  {
    title: "Locking deletes the cache",
    text: "When a tab locks, Maroni deletes the cache and the tab's copy of the key. A tab that stays unlocked, as the one where you changed your password does, has the same key and caches again when its data next changes.",
  },
  {
    title: "Closing the tab leaves the cache behind",
    text: "It stays in this browser, encrypted, until Maroni next opens in a locked tab, which deletes it.",
  },
  {
    title: "A cache left behind opens with your wallet's key",
    text: `A browser that brings the closed tab back within ${IDLE} of the last use can read it. So can anyone with a copy of this browser's data who can unlock your wallet.`,
  },
  LEDGER_KEYS,
  SOCIAL_KEYS,
];

export const WEB_PASSWORD_FACTS: readonly SecurityFact[] = [
  PASSWORD_STAYS_WITH_YOU,
  noPasswordReset(
    "If you forget it, reset the wallet from the lock screen and import your seed phrases again with a new password."
  ),
  PASSWORD_AND_COPY,
  SEED_PHRASE_NEEDS_NO_PASSWORD,
  PASSWORD_CHANGE,
];

/** `canLock`: whether this wallet offers Lock Maroni, as the menu does. */
export const webLockingFacts = ({
  canLock,
  passkeyUnlock,
}: { canLock: boolean } & PasskeyUnlockState): readonly SecurityFact[] => [
  {
    title: "Unlocking opens this tab only",
    text: "The tab keeps the key to your wallet data until its session ends. Your secrets still need your password. Maroni opened in a new tab starts locked.",
  },
  {
    title: `Maroni locks after ${IDLE} without use`,
    text: `Clicking, tapping, typing or scrolling in any unlocked Maroni tab counts as use and keeps all of them open. A dApp request, a page left open or moving the pointer doesn't. After ${IDLE} without use, every tab goes back to the lock screen, also tabs in the background.`,
  },
  {
    title: "Closing the tab ends its session",
    text: `A browser that reopens closed tabs can bring a session back if Maroni was used in the last ${IDLE}.`,
  },
  {
    title: "A password change locks your other tabs",
    text: "So does adding or removing a seed phrase or a secret key. A locked tab opens again with your current password.",
  },
  ...(canLock
    ? [
        {
          title: "Lock Maroni locks every tab now",
          text: `It also deletes the cached balances and history${passkeyUnlock ? " and turns off passkey unlock" : ""}. Every tab opens at the lock screen.`,
        },
      ]
    : []),
  SIGNING_ASKS,
];

export const WEB_WRONG_PASSWORD_FACTS: readonly SecurityFact[] = [
  WRONG_PASSWORD_WAITS,
  waitCoversEveryPrompt(
    "The count is kept in this browser's storage, so it covers every tab and lasts through a reload."
  ),
  LIMIT_IS_ONLY_IN_THE_APP,
  {
    title: "Backup file passwords are not counted",
    text: "A wrong password for a backup file you import starts no wait. Whoever has the file can try passwords on it elsewhere, so a wait here would only hold you up.",
  },
];

export const webBackupFacts = ({ passkeyUnlock }: PasskeyUnlockState): readonly SecurityFact[] => [
  {
    title: "A backup file is a copy of this browser's wallet",
    text: `It holds what Maroni stores for your wallet in this browser, encrypted the same way.${passkeyUnlock ? " Passkey unlock is not in it." : ""}`,
  },
  {
    title: "It restores in any browser",
    text: "Maroni on the web restores it on any device. It asks for the password your wallet had when you saved the file, or for the social sign-in of its first account.",
  },
  OLDER_BACKUPS,
];

export const webLimitFacts = ({ passkeyUnlock }: PasskeyUnlockState): readonly SecurityFact[] => [
  NO_COPY_ONLINE,
  NO_RECOVERY,
  passkeyUnlock
    ? {
        title: "A passkey only reopens the wallet here",
        text: "Your passkey opens your wallet in this browser, but it can't sign: your seed phrases and secret keys stay encrypted with your password alone. Maroni stores nothing in your system's keychain. Your passkey manager keeps the passkey, and it may be your system's or one that syncs; anyone who can use the passkey in this browser can open your wallet here. A synced passkey opens nothing on your other devices, because the key it unlocks is kept in this browser, not in the passkey.",
      }
    : {
        title: "No fingerprint, face or passkey unlock here",
        text: "Passkey unlock is off in this browser, and Maroni stores nothing in your system's keychain. Your password is what protects your wallet.",
      },
];

/** What the Passkey unlock section says, when this browser and wallet can use it. */
export const WEB_PASSKEY_FACTS: readonly SecurityFact[] = [
  {
    title: "It reopens Maroni in this browser",
    text: "Your fingerprint, face or device PIN opens the wallet here instead of your password. Other browsers and devices still ask for the password.",
  },
  {
    title: "Signing still needs your password",
    text: "Sending, signing and changing your password ask for it as before.",
  },
  {
    title: "Lock Maroni turns it off",
    text: `So do changing your password, signing out, resetting the wallet and restoring a backup. Closing the tab and the lock after ${IDLE} without use don't.`,
  },
  {
    title: "Turning it off doesn't delete the passkey",
    text: "Turning it off and Lock Maroni remove what this browser stores. The passkey may stay in your passkey manager, and until you delete it there it can still open a copy of this browser's data made while passkey unlock was on, which shows your wallet but never your secrets.",
  },
];

export const WEB_PASSKEY_UNSUPPORTED: SecurityFact = {
  title: "This browser can't use passkey unlock",
  text: "It needs passkeys with the PRF extension. Your password unlocks Maroni as before.",
};

export const WEB_PASSKEY_NEEDS_PASSWORD: SecurityFact = {
  title: "Passkey unlock is for wallets with a password",
  text: "This wallet's lock screen doesn't ask for a password, so a passkey has nothing to stand in for.",
};

export const WEB_SECURITY_GROUP_TITLES = {
  storage: WEB_STORAGE_TITLE,
  passkey: "Passkey unlock",
  ...SECURITY_GROUP_TITLES,
} as const;

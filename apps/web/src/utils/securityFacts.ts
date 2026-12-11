import {
  LEDGER_KEYS,
  LIMITS,
  LIMIT_IS_ONLY_IN_THE_APP,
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

import { SESSION_DURATION } from "./sessionExpiry";

/**
 * What the Security menu says about this browser, where the web app differs from the desktop app.
 *
 * Each statement rests on code: the encrypted layout and what it leaves readable
 * (packages/state/src/persistence/webLayout.ts, cryptoEnvelope.ts, utils/localEncryptionKey.ts),
 * the query cache (./queryCache.ts), the session (./sessionExpiry.ts), locking (./lockWallet.ts),
 * the wrong-password count in localStorage (packages/state/src/utils/passwordAttempts.ts) and
 * backup files (packages/state/src/hooks/backup.ts, hooks/session.ts). Change them together.
 */

const SESSION = formatDuration(SESSION_DURATION);

export const WEB_STORAGE_TITLE = "How your wallet is stored in this browser";

export const WEB_STORAGE_FACTS: readonly SecurityFact[] = [
  SECRETS_ENCRYPTED,
  {
    title: "The rest of your wallet is encrypted too",
    text: "Your accounts, contacts, networks, multisig accounts, batches and app connections are encrypted with a random key. That key is stored locked with the secret of your wallet's first account, so it opens only when you unlock.",
  },
  {
    title: "A few things stay readable",
    text: "Your first account's address and name stay readable so the lock screen can show them, and so does the count of wrong passwords. Beacon and WalletConnect also keep records of your connected apps in this browser, without this encryption.",
  },
  {
    title: "Balances and history are cached while a tab is unlocked",
    text: "Maroni caches balances, tokens and history in this browser without encryption. Locking deletes the cache. If you close the tab instead, the cache stays until Maroni next opens in a locked tab.",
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
export const webLockingFacts = ({ canLock }: { canLock: boolean }): readonly SecurityFact[] => [
  {
    title: "Unlocking opens this tab only",
    text: "The tab keeps the key to your wallet data until its session ends. Your secrets still need your password. Maroni opened in a new tab starts locked.",
  },
  {
    title: `A tab locks ${SESSION} after you unlock it`,
    text: "Using Maroni doesn't extend the time. When it is up, the tab goes back to the lock screen.",
  },
  {
    title: "Closing the tab ends its session",
    text: `A browser that reopens closed tabs can bring a session back until its ${SESSION} are over.`,
  },
  ...(canLock
    ? [
        {
          title: "Lock Maroni locks this tab now",
          text: "It also deletes the cached balances and history. Other unlocked tabs stay unlocked until they lock.",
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

export const WEB_BACKUP_FACTS: readonly SecurityFact[] = [
  {
    title: "A backup file is a copy of this browser's wallet",
    text: "It holds what Maroni stores for your wallet in this browser, encrypted the same way.",
  },
  {
    title: "It restores in any browser",
    text: "Maroni on the web restores it on any device. It asks for the password your wallet had when you saved the file, or for the social sign-in of its first account.",
  },
  OLDER_BACKUPS,
];

export const WEB_LIMIT_FACTS: readonly SecurityFact[] = LIMITS;

export const WEB_SECURITY_GROUP_TITLES = {
  storage: WEB_STORAGE_TITLE,
  ...SECURITY_GROUP_TITLES,
} as const;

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
  noPasswordReset,
  waitCoversEveryPrompt,
} from "@maroni/state";

/**
 * What the Security section of the settings says about this computer, where the desktop app
 * differs from the web app.
 *
 * Each statement rests on code: the plain JSON layout in localStorage, which Electron keeps in the
 * app's data folder (./store.ts, packages/state/src/persistence/persistor.ts `plainLayout`,
 * public/appIdentity.js), the query cache in IndexedDB (../providers/ReactQueryProvider.tsx), the
 * absence of a lock screen (../routerConfig.tsx), off-boarding (../components/Offboarding/offboard.ts,
 * public/localData.js), the password prompts (SignButton,
 * MasterPassword, ChangePasswordForm), the wrong-password count in localStorage
 * (packages/state/src/utils/passwordAttempts.ts) and backup files (./useSaveBackup.tsx,
 * packages/state/src/hooks/backup.ts, RestoreBackupFile). Change them together.
 */

export const DESKTOP_STORAGE_TITLE = "How your wallet is stored on this computer";

export const DESKTOP_STORAGE_FACTS: readonly SecurityFact[] = [
  SECRETS_ENCRYPTED,
  {
    title: "Everything else is stored unencrypted",
    text: "Your account addresses and names, contacts, networks, multisig accounts, batches, batch templates and app connections are saved as plain text in Maroni's data folder on this computer. Anyone who can read your files can read them, though not your secrets.",
  },
  {
    title: "Balances and history are cached there too",
    text: "Maroni caches balances, tokens and history in the same folder, without encryption.",
  },
  {
    title: "Off-board Wallet deletes it from this computer",
    text: "Off-board Wallet, in the advanced settings, deletes your accounts, contacts, settings, cached balances and history, and Maroni's log file. Removing your last account keeps your contacts, settings and some cached data. Deleted data can remain in Maroni's data folder or on the disk until it is overwritten.",
  },
  LEDGER_KEYS,
  SOCIAL_KEYS,
];

export const DESKTOP_PASSWORD_FACTS: readonly SecurityFact[] = [
  PASSWORD_STAYS_WITH_YOU,
  noPasswordReset(
    "If you forget it, off-board the wallet in the advanced settings and import your seed phrases again with a new password."
  ),
  PASSWORD_AND_COPY,
  SEED_PHRASE_NEEDS_NO_PASSWORD,
  PASSWORD_CHANGE,
];

export const DESKTOP_LOCKING_FACTS: readonly SecurityFact[] = [
  {
    title: "Maroni on this computer never locks",
    text: "It has no lock screen and no time limit. Anyone using your computer while you are signed in to it can open Maroni and see your accounts, balances, history and contacts without the password. Lock your computer when you leave it.",
  },
  SIGNING_ASKS,
  {
    title: "Other uses of your secrets ask too",
    text: "Maroni also asks for your password before it adds a seed phrase or secret key account, changes the password or saves a backup file.",
  },
];

export const DESKTOP_WRONG_PASSWORD_FACTS: readonly SecurityFact[] = [
  WRONG_PASSWORD_WAITS,
  waitCoversEveryPrompt(
    "The count is kept in Maroni's data folder, so it lasts through a restart of the app."
  ),
  LIMIT_IS_ONLY_IN_THE_APP,
];

export const DESKTOP_BACKUP_FACTS: readonly SecurityFact[] = [
  {
    title: "A backup file is a copy of the wallet on this computer",
    text: "Download backup file asks for your password, then saves what Maroni stores for your wallet in its data folder.",
  },
  {
    title: "Only the secrets in it are encrypted",
    text: "Its seed phrases and secret keys stay encrypted with your password. The account names, addresses, contacts and networks in it can be read by anyone who has the file.",
  },
  {
    title: "Restoring it needs no password",
    text: "Maroni on another computer restores it without asking for one. Signing afterwards needs the password the wallet had when you saved the file.",
  },
  OLDER_BACKUPS,
];

export const DESKTOP_LIMIT_FACTS: readonly SecurityFact[] = LIMITS;

export const DESKTOP_SECURITY_GROUP_TITLES = {
  storage: DESKTOP_STORAGE_TITLE,
  ...SECURITY_GROUP_TITLES,
} as const;

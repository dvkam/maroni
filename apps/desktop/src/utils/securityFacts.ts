import { AES_MODE, PASSWORD_KEY_DERIVATION } from "@maroni/crypto";
import {
  IDLE_LOCK_MS,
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

/**
 * What the Security section of the settings says about this computer, where the desktop app
 * differs from the web app.
 *
 * Each statement rests on code: the encrypted layout in localStorage and the fields it leaves
 * plain (packages/state/src/persistence/desktopLayout.ts, storageKey.ts, cryptoEnvelope.ts), which
 * Electron keeps in the app's data folder (public/appIdentity.js); the vault that holds the key in
 * memory only, opens the wallet with the password and converts an earlier version's plain wallet
 * (../vault/vault.ts, ../vault/VaultGate.tsx, packages/state/src/persistence/desktopConversion.ts);
 * locking: Lock Maroni (../components/SideNavbar.tsx, ../vault/useLockMaroni.ts) and the locks
 * after a while without use and at sleep (../vault/lockTriggers.ts,
 * packages/state/src/session/idleLock.ts, public/electron.js);
 * the query cache in IndexedDB, encrypted with the same key (../vault/vault.ts); Beacon's own
 * storage (packages/state/src/beacon/WalletClient.ts); the display settings
 * (packages/components DisplayPreferences.ts); off-boarding (../components/Offboarding/offboard.ts,
 * public/localData.js); the password prompts (SignButton, MasterPassword, ChangePasswordForm, the
 * onboarding's Choose a Password step); the wrong-password count in localStorage
 * (packages/state/src/utils/passwordAttempts.ts) and backup files (./useSaveBackup.tsx,
 * packages/state/src/hooks/desktopBackup.ts and encryptedBackupFile.ts, RestoreBackupFile,
 * RestoreBackupPassword, ../vault/restore.ts). Change them together.
 */

export const DESKTOP_STORAGE_TITLE = "How your wallet is stored on this computer";

const { algorithm, hash, iterations, keyBits } = PASSWORD_KEY_DERIVATION;

const IDLE = formatDuration(IDLE_LOCK_MS);

export const DESKTOP_STORAGE_FACTS: readonly SecurityFact[] = [
  SECRETS_ENCRYPTED,
  {
    title: "The rest of your wallet is encrypted too",
    text: "Your account addresses and names, contacts, networks, multisig accounts, batches, batch templates and Maroni's own list of the apps you connected are encrypted with a random key. That key is stored locked with your password, so they can be read only after you unlock Maroni.",
    detail: `${AES_MODE} for each field, with a 256-bit key derived from the random key by HKDF-SHA256. The random key is locked with ${AES_MODE} and a ${keyBits}-bit key from ${algorithm}-${hash}, ${iterations.toLocaleString("en-US")} iterations.`,
  },
  {
    title: "A few things stay readable",
    text: `The count of wrong passwords and your display settings stay readable, so the lock screen works before you unlock. So do the time Maroni was last used and a random ID of its current session, which the lock after ${IDLE} without use reads. So do the fingerprints of your seed phrases and the addresses of your secret key accounts, next to the encrypted seed phrases and secret keys. Beacon keeps its records of your connected apps, including the account each may use, in Maroni's data folder without this encryption.`,
  },
  {
    title: "Balances and history are cached encrypted",
    text: "Maroni caches balances, tokens and history in the same folder, encrypted with the same key.",
  },
  {
    title: "A wallet from an earlier version is encrypted at the first unlock",
    text: "Maroni encrypts the wallet an earlier version saved in plain text the first time you unlock it, then deletes the plain copy. Some things stay as they were until you off-board: settings an earlier version saved without any account, settings Maroni could not read or that differ from the ones it encrypted, and a plain wallet found next to an encrypted one. Parts of the plain copies can also remain in Maroni's data folder until those files are rewritten. Off-board Wallet deletes them.",
  },
  {
    title: "Off-board Wallet deletes it from this computer",
    text: "Off-board Wallet, in the advanced settings or on the lock screen, deletes your accounts, contacts, settings, cached balances and history, and Maroni's log file. Removing your last account keeps your contacts, settings and some cached data, still encrypted. Deleted data can remain in Maroni's data folder or on the disk until it is overwritten.",
  },
  LEDGER_KEYS,
  SOCIAL_KEYS,
];

export const DESKTOP_PASSWORD_FACTS: readonly SecurityFact[] = [
  PASSWORD_STAYS_WITH_YOU,
  noPasswordReset(
    "If you forget it, off-board the wallet on the lock screen and import your seed phrases again with a new password."
  ),
  {
    title: "Every wallet has a password",
    text: "Maroni asks you to choose one when you set up a wallet, also one with only Ledger or social accounts, because the password is what opens Maroni.",
  },
  PASSWORD_AND_COPY,
  SEED_PHRASE_NEEDS_NO_PASSWORD,
  PASSWORD_CHANGE,
  {
    title: "The key to the rest of your wallet changes with it",
    text: "When you change your password, Maroni locks the random key with the new one in the same step.",
  },
];

export const DESKTOP_LOCKING_FACTS: readonly SecurityFact[] = [
  {
    title: "Maroni opens locked",
    text: "Each time you start Maroni or open its window again, it asks for your password before it shows your wallet.",
  },
  {
    title: `Maroni locks after ${IDLE} without use`,
    text: `Clicking, typing or scrolling in Maroni's window counts as use. A dApp request, a window left open or moving the pointer doesn't. A minimised or hidden window keeps counting and locks after ${IDLE} too.`,
  },
  {
    title: "Sleep locks it too",
    text: "Maroni locks when your computer goes to sleep, and on macOS and Windows when you lock your computer.",
  },
  {
    title: "Lock Maroni locks it now",
    text: "Lock Maroni, in the side menu and here, writes what is pending and goes back to the lock screen. What you had open, such as a form or a sign page, closes without signing anything. Your batches stay.",
  },
  {
    title: "Locking keeps the encrypted cache",
    text: "Cached balances and history stay encrypted in Maroni's data folder, so they show again soon after you unlock.",
  },
  {
    title: "The key stays in memory only",
    text: "While Maroni is unlocked, the key is in its memory, and Maroni never writes it to disk; your system can still copy that memory to disk when it swaps or hibernates. Anyone using your computer while Maroni is unlocked can see your accounts, balances, history and contacts without the password.",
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
  {
    title: "Backup file passwords are not counted",
    text: "A wrong password for a backup file you restore starts no wait. Whoever has the file can try passwords on it elsewhere, so a wait here would only hold you up.",
  },
];

export const DESKTOP_BACKUP_FACTS: readonly SecurityFact[] = [
  {
    title: "A backup file is a copy of the wallet on this computer",
    text: "Download backup file asks for your password, then saves your wallet encrypted with it.",
  },
  {
    title: "The whole file is encrypted with that password",
    text: "The account names, addresses, contacts, networks and everything else in it are encrypted, and its seed phrases and secret keys stay encrypted inside it as well. Without the password, the file shows that it is a Maroni backup, how it is encrypted and how large it is. Nothing of your wallet can be read from it.",
  },
  {
    title: "Restoring it asks for that password",
    text: "Restore from Backup asks for the password the file was saved with. Maroni then opens the restored wallet with it.",
  },
  {
    title: "Backup files from earlier versions are not encrypted as a whole",
    text: "They restore after you enter the password the wallet had, or choose one if it had none. Anyone who has one can read the account names, addresses, contacts, networks and the rest in it. Only its seed phrases and secret keys are encrypted.",
  },
  OLDER_BACKUPS,
];

export const DESKTOP_LIMIT_FACTS: readonly SecurityFact[] = LIMITS;

export const DESKTOP_SECURITY_GROUP_TITLES = {
  storage: DESKTOP_STORAGE_TITLE,
  ...SECURITY_GROUP_TITLES,
} as const;

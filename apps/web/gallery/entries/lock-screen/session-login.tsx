import { mockSocialAccount } from "@maroni/core";
import { PASSKEY_UNLOCK_KEY, WRAPPED_NONCE_KEY, accountsActions } from "@maroni/state";

import { LOCK_REASON_KEY, type LockReason } from "../../../src/utils/sessionExpiry";
import { SessionLogin } from "../../../src/views/SessionLogin/SessionLogin";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// Base64url of `size` bytes of one value: the shape a stored passkey unlock has. Its contents do
// not matter here; the gallery shows the screen, and a prompt never succeeds in it.
const filler = (size: number, byte: number) =>
  btoa(String.fromCharCode(...new Uint8Array(size).fill(byte)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

// The fixture wallet stored in this browser, as the lock screen reads it before any unlock.
const storedWallet = async (fixture: GalleryFixture) => {
  await addFixtureWallet(fixture);
  fixture.store.dispatch(accountsActions.setDefaultAccount());
  const { defaultAccount, seedPhrases } = fixture.store.getState().accounts;
  localStorage.setItem(
    "maroni:persist:v1:accounts",
    JSON.stringify({
      defaultAccount: JSON.stringify(defaultAccount),
      seedPhrases: JSON.stringify(seedPhrases),
    })
  );
  localStorage.setItem(WRAPPED_NONCE_KEY, "the wrapped key of the gallery wallet");
};

// Passkey unlock turned on in this browser: a credential id, a 32-byte salt, and the 64-character
// session key sealed with its 12-byte IV and 16-byte tag.
const withPasskeyUnlock = async (fixture: GalleryFixture) => {
  await storedWallet(fixture);
  localStorage.setItem(
    PASSKEY_UNLOCK_KEY,
    JSON.stringify({
      v: 1,
      credentialId: filler(16, 1),
      salt: filler(32, 2),
      sealed: filler(92, 3),
    })
  );
};

// A wallet of one Google account stored in this browser: the lock screen offers its sign-in.
const storedSocialAccount = ({ store }: GalleryFixture): Promise<void> => {
  const account = mockSocialAccount(0, "Google account", "google");
  store.dispatch(accountsActions.addAccount(account));
  store.dispatch(accountsActions.setDefaultAccount());
  localStorage.setItem(
    "maroni:persist:v1:accounts",
    JSON.stringify({ defaultAccount: JSON.stringify(account) })
  );
  localStorage.setItem(WRAPPED_NONCE_KEY, "the wrapped key of the gallery wallet");
  return Promise.resolve();
};

// The fixture wallet in a tab that locked itself, with the reason it keeps for its lock screen.
const lockedBecause = (reason: LockReason) => async (fixture: GalleryFixture) => {
  await storedWallet(fixture);
  sessionStorage.setItem(LOCK_REASON_KEY, JSON.stringify(reason));
};

export default defineEntry({
  opens: "page",
  cataloged: true,
  states: {
    social: {
      texts: ["Welcome back!", "Sign in with Google"],
      setup: storedSocialAccount,
      render: () => <SessionLogin />,
    },
    password: {
      texts: ["Welcome back!", "Forgot password? Reset wallet"],
      setup: storedWallet,
      render: () => <SessionLogin />,
    },
    "passkey-unlock": {
      texts: ["Welcome back!", "Unlock with passkey"],
      setup: withPasskeyUnlock,
      render: () => <SessionLogin />,
    },
    // Nothing was used in any tab for 15 minutes.
    idle: {
      texts: ["Welcome back!", "Maroni locked after 15 minutes without use."],
      setup: lockedBecause({ ended: "idle" }),
      render: () => <SessionLogin />,
    },
    // Lock Maroni was pressed in another tab.
    "locked-elsewhere": {
      texts: ["Welcome back!", "Maroni was locked in another tab."],
      setup: lockedBecause({ ended: "lockedElsewhere" }),
      render: () => <SessionLogin />,
    },
    // A tab that locked itself because the password was changed in another tab.
    "password-changed-elsewhere": {
      texts: ["Welcome back!", "Your password was changed in another tab."],
      setup: lockedBecause({ change: "passwordChanged", lostChanges: false }),
      render: () => <SessionLogin />,
    },
    // The longest reason: the wallet changed in another tab while this one had unsaved changes.
    "wallet-changed-elsewhere": {
      texts: ["Welcome back!", "Changes you made in this tab just before may not have been saved."],
      setup: lockedBecause({ change: "walletChanged", lostChanges: true }),
      render: () => <SessionLogin />,
    },
  },
});

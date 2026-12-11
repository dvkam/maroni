import { createAttemptLimiter, createKeyValueAttemptStorage } from "@maroni/crypto";
import { PASSKEY_UNLOCK_KEY, accountsActions } from "@maroni/state";

import { SecurityMenu } from "../../../src/components/Menu/SecurityMenu/SecurityMenu";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// Records wrong passwords the way every password prompt does: with the app's attempt limiter, in
// the browser storage the panel reads them from, at the page's time, which the gallery fixes.
const wrongPasswords = (count: number) => async (fixture: GalleryFixture) => {
  await addFixtureWallet(fixture);
  const limiter = createAttemptLimiter(createKeyValueAttemptStorage(localStorage));
  for (let attempt = 0; attempt < count; attempt++) {
    await limiter.recordResult(false, Date.now());
  }
};

// The fixture wallet with its first account as the one the lock screen asks the password of,
// which is what passkey unlock stands in for.
const walletWithPassword = async (fixture: GalleryFixture) => {
  await addFixtureWallet(fixture);
  fixture.store.dispatch(accountsActions.setDefaultAccount());
};

// Passkey unlock turned on in this browser. The panel only reads whether it is there.
const withPasskeyUnlock = async (fixture: GalleryFixture) => {
  await walletWithPassword(fixture);
  localStorage.setItem(
    PASSKEY_UNLOCK_KEY,
    JSON.stringify({ v: 1, credentialId: "AQEBAQEBAQEBAQEBAQEBAQ", salt: "", sealed: "" })
  );
};

export default defineEntry({
  opens: "drawer",
  cataloged: true,
  states: {
    "no-wrong-passwords": {
      texts: ["Security", "No failed attempts"],
      setup: addFixtureWallet,
      render: () => <SecurityMenu />,
    },
    "two-wrong-passwords": {
      texts: ["2 failed attempts in a row", "The next wrong password starts a wait of 1 minute."],
      setup: wrongPasswords(2),
      render: () => <SecurityMenu />,
    },
    "running-wait": {
      texts: ["3 failed attempts in a row", "Maroni checks passwords again in", "1:00"],
      setup: wrongPasswords(3),
      render: () => <SecurityMenu />,
    },
    "passkey-unlock-off": {
      texts: [
        "Passkey unlock",
        "Turn on passkey unlock",
        "No fingerprint, face or passkey unlock here",
      ],
      setup: walletWithPassword,
      render: () => <SecurityMenu />,
    },
    "passkey-unlock-on": {
      texts: [
        "On in this browser",
        "Turn off passkey unlock",
        "A passkey only reopens the wallet here",
      ],
      setup: withPasskeyUnlock,
      render: () => <SecurityMenu />,
    },
  },
});

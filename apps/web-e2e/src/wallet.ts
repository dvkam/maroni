import { mnemonic1 } from "@maroni/test-utils/mnemonic";
import { derivePublicKeyPair, getDefaultDerivationPath } from "@maroni/tezos";

// The fixture seed phrase of the unit tests. It holds no funds on any network, and every
// request the app makes about it is answered by the suite.
export const SEED_PHRASE = mnemonic1;

// The password the web app's own unit tests set up a wallet with (SetupPassword.test.tsx). It
// passes the strength check of the password form.
export const PASSWORD = "Qwerty123123!23vcxz";

// Derived with the repository's own code and the path template the import form starts with,
// so the suite expects whatever the app derives and is not a copy of a hard-coded address.
const deriveAccount = async (index: number) => {
  const { pkh } = await derivePublicKeyPair(
    SEED_PHRASE,
    getDefaultDerivationPath(index),
    "ed25519"
  );
  return pkh;
};

// The account the import creates, and the next one, which the import looks up to decide
// whether to restore more than one account.
export const [FIRST_ACCOUNT, NEXT_ACCOUNT] = await Promise.all([
  deriveAccount(0),
  deriveAccount(1),
]);

// What the answered TzKT account row says the first account holds, in mutez.
export const FIRST_ACCOUNT_BALANCE = 1_234_567_891;

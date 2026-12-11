import { mnemonic1, mnemonic2 } from "@maroni/test-utils/mnemonic";
import { derivePublicKeyPair, getDefaultDerivationPath } from "@maroni/tezos";

// The fixture seed phrase of the unit tests. It holds no funds on any network, and every
// request the app makes about it is answered by the suite.
export const SEED_PHRASE = mnemonic1;

// The password the web app's own unit tests set up a wallet with (SetupPassword.test.tsx). It
// passes the strength check of the password form.
export const PASSWORD = "Qwerty123123!23vcxz";

// Derived with the repository's own code and the path template the import form starts with,
// so the suite expects whatever the app derives and is not a copy of a hard-coded address.
const deriveAccount = async (seedPhrase: string, index: number) =>
  derivePublicKeyPair(seedPhrase, getDefaultDerivationPath(index), "ed25519");

const [firstAccount, nextAccount, otherWalletAccount] = await Promise.all([
  deriveAccount(SEED_PHRASE, 0),
  deriveAccount(SEED_PHRASE, 1),
  deriveAccount(mnemonic2, 0),
]);

// The account the import creates, and the next one, which the import looks up to decide
// whether to restore more than one account.
export const FIRST_ACCOUNT = firstAccount.pkh;
export const NEXT_ACCOUNT = nextAccount.pkh;

// The key the node reports for the first account, which has revealed it, and that its
// signatures are checked with.
export const FIRST_ACCOUNT_PUBLIC_KEY = firstAccount.pk;

// Someone else's account to send to: the first account of another fixture seed phrase of the
// unit tests, which this wallet does not hold.
export const RECIPIENT = otherWalletAccount.pkh;

// What the answered TzKT account row says the first account holds, in mutez.
export const FIRST_ACCOUNT_BALANCE = 1_234_567_891;

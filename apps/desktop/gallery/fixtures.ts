import {
  type MnemonicAccount,
  type Operation,
  makeAccountOperations,
  mockMnemonicAccount,
} from "@maroni/core";
import { accountsActions, batchesActions } from "@maroni/state";
import { encryptedMnemonic1, mnemonic1, mnemonic2 } from "@maroni/test-utils/mnemonic";
import {
  type Address,
  MAINNET,
  derivePublicKeyPair,
  getDefaultDerivationPath,
  parsePkh,
} from "@maroni/tezos";

import { type GalleryFixture } from "./entry";

const SEED_FINGERPRINT = "gallery";

// The fixture seed phrases of the unit tests and the flow suite, which hold nothing on any
// network. The first account of mnemonic1 is the one the flow suite's node and TzKT answers are
// about, so a screen that asks the network about it gets the suite's answers. The password that
// decrypts mnemonic1 is the unit tests' "123123123".
const derive = async (mnemonic: string, index: number) =>
  derivePublicKeyPair(mnemonic, getDefaultDerivationPath(index), "ed25519");

const deriveAccount = async (index: number, label: string): Promise<MnemonicAccount> => {
  const { pk, pkh } = await derive(mnemonic1, index);
  return mockMnemonicAccount(index, {
    pk,
    address: { type: "implicit", pkh },
    label,
    seedFingerPrint: SEED_FINGERPRINT,
  });
};

/**
 * Puts the fixture wallet's two accounts in the store, the first one selected. `mainLabel` names
 * the first account, for a state that shows how a long name fits.
 */
export const addFixtureWallet = async ({ store }: GalleryFixture, mainLabel = "Main account") => {
  const [main, savings] = await Promise.all([
    deriveAccount(0, mainLabel),
    deriveAccount(1, "Savings"),
  ]);
  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: SEED_FINGERPRINT,
      accounts: [main, savings],
      encryptedMnemonic: encryptedMnemonic1,
    })
  );
  store.dispatch(accountsActions.setCurrent(main.address.pkh));
  return { main, savings };
};

/**
 * Puts only the fixture wallet's first account in the store, for a screen that asks TzKT about
 * all the wallet's accounts at once: the suite answers for the first account alone.
 */
export const addFirstAccount = async ({ store }: GalleryFixture) => {
  const main = await deriveAccount(0, "Main account");
  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: SEED_FINGERPRINT,
      accounts: [main],
      encryptedMnemonic: encryptedMnemonic1,
    })
  );
  store.dispatch(accountsActions.setCurrent(main.address.pkh));
  return { main };
};

/** An address the wallet does not hold: the first account of another fixture seed phrase. */
export const strangerAddress = async () => parsePkh((await derive(mnemonic2, 0)).pkh);

/** A transfer of `tez` tez to `recipient`. */
export const sendTez = (tez: number, recipient: Address): Operation => ({
  type: "tez",
  amount: String(tez * 1_000_000),
  recipient,
});

/** Queues operations of an account in the batch cart on mainnet. */
export const queue = (
  { store }: GalleryFixture,
  account: MnemonicAccount,
  operations: Operation[]
) => {
  store.dispatch(
    batchesActions.add({
      operations: makeAccountOperations(account, account, operations),
      network: MAINNET,
    })
  );
};

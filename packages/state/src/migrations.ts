import { getNetworksForContracts } from "@umami/multisig";
import { type Network, isValidContractPkh, isValidImplicitPkh } from "@umami/tezos";
import { produce } from "immer";
import fromPairs from "lodash/fromPairs";
import identity from "lodash/identity";
import { type PersistedState } from "redux-persist";

import { type MigrationManifest, type MigrationState } from "./createAsyncMigrate";
import { announcementInitialState as announcementsInitialState } from "./slices/announcement";

export const VERSION = 9;

type MigrationNetwork = Network & { buyTezUrl?: string; rpcUrl: string };
type MigrationContact = { pkh: string; network?: string; [key: string]: unknown };
type MainStoreMigrationState = NonNullable<PersistedState> & {
  multisigs: { labelsMap: Record<string, unknown> };
  announcement?: typeof announcementsInitialState;
  networks: { current: MigrationNetwork; available: MigrationNetwork[] };
  assets: {
    transfers: Record<string, unknown>;
    accountStates?: Record<string, unknown>;
    block?: { level: unknown };
    blockLevel?: unknown;
    balances?: unknown;
    delegationLevels?: unknown;
  };
  contacts: Record<string, MigrationContact>;
};

type MigrationAccount = {
  type: string;
  curve?: string;
  derivationPath?: string;
  derivationPathTemplate?: string;
  isVerified?: boolean;
};

type AccountsMigrationState = NonNullable<PersistedState> & {
  items: MigrationAccount[];
};

const asMainState = (state: MigrationState) => state as MainStoreMigrationState;
const asAccountsState = (state: MigrationState) => state as AccountsMigrationState;

export const mainStoreMigrations: MigrationManifest = {
  0: state =>
    produce(asMainState(state), draft => {
      draft.multisigs.labelsMap = {};
    }),
  1: state =>
    produce(asMainState(state), draft => {
      draft.announcement = announcementsInitialState;
    }),
  2: identity,
  3: state =>
    produce(asMainState(state), draft => {
      if (draft.networks.current.name === "ghostnet") {
        draft.networks.current.buyTezUrl = "https://faucet.ghostnet.teztnets.com/";
      }
      for (const network of draft.networks.available) {
        if (network.name === "ghostnet") {
          network.buyTezUrl = "https://faucet.ghostnet.teztnets.com/";
          break;
        }
      }
    }),
  4: identity,
  5: state =>
    produce(asMainState(state), draft => {
      delete draft.assets.transfers["tez"];
    }),
  6: async state => {
    const mainState = asMainState(state);
    const implicitAccounts = Object.values(mainState.contacts)
      .filter(contact => isValidImplicitPkh(contact.pkh))
      .map(
        contact => [contact.pkh, { ...contact, network: undefined }] as [string, MigrationContact]
      );

    const contractPkhs = Object.values(mainState.contacts)
      .filter(contact => isValidContractPkh(contact.pkh))
      .map(contact => contact.pkh);

    const contractsWithNetworks = await getNetworksForContracts(
      mainState.networks.available,
      contractPkhs
    );
    const contractAccounts = [...contractsWithNetworks.entries()].map(
      ([pkh, network]) =>
        [pkh, { ...mainState.contacts[pkh], network }] as [string, MigrationContact]
    );

    return produce(mainState, draft => {
      draft.contacts = fromPairs([...implicitAccounts, ...contractAccounts]);
    });
  },
  7: state =>
    produce(asMainState(state), draft => {
      draft.assets.accountStates = {};
      draft.assets.block = { level: draft.assets.blockLevel };
      delete draft.assets["blockLevel"];
      delete draft.assets["balances"];
      delete draft.assets["delegationLevels"];
    }),
  8: identity,
  9: state =>
    produce(asMainState(state), draft => {
      if (draft.networks.current.name === "mainnet") {
        draft.networks.current.rpcUrl = "https://mainnet.tezos.ecadinfra.com";
      } else if (draft.networks.current.name === "ghostnet") {
        draft.networks.current.rpcUrl = "https://ghostnet.tezos.ecadinfra.com";
      }
      for (const network of draft.networks.available) {
        if (network.name === "mainnet") {
          network.rpcUrl = "https://mainnet.tezos.ecadinfra.com";
        } else if (network.name === "ghostnet") {
          network.rpcUrl = "https://ghostnet.tezos.ecadinfra.com";
        }
      }
    }),
  10: identity,
};

export const accountsMigrations: MigrationManifest = {
  0: identity,
  1: identity,
  2: state =>
    produce(asAccountsState(state), draft => {
      draft.items.forEach(account => {
        if (account.type === "secret_key") {
          account.curve = "ed25519";
        }
      });
    }),
  3: identity,
  4: state =>
    produce(asAccountsState(state), draft => {
      draft.items.forEach(account => {
        if (account.type === "ledger" && !account.derivationPathTemplate) {
          account.derivationPathTemplate = undefined;

          if (account.derivationPath === "44'/1729'/0'/0'") {
            account.derivationPathTemplate = "44'/1729'/?'/0'";
          } else if (account.derivationPath === "44'/1729'/0'/0'/0'") {
            account.derivationPathTemplate = "44'/1729'/?'/0'/0'";
          }
        }
      });
    }),
  5: identity,
  6: identity,
  7: identity,
  8: state =>
    produce(asAccountsState(state), draft => {
      draft.items.forEach(account => {
        if (account.type === "mnemonic") {
          account.isVerified = true;
        }
      });
    }),
  9: identity,
  10: identity,
};

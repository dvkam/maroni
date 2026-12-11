import { withTimeout } from "@maroni/core";
import {
  type Network,
  SHADOWNET,
  isEtherlinkMichelson,
  isValidContractPkh,
  isValidImplicitPkh,
} from "@maroni/tezos";
import { type PersistedState } from "redux-persist";

import { type MigrationManifest, type MigrationState } from "./createAsyncMigrate";
import { announcementInitialState as announcementsInitialState } from "./slices/announcement";

const identity = <T>(value: T): T => value;

export const VERSION = 13;
const LEGACY_CONTACT_LOOKUP_TIMEOUT_MS = 2_000;
// One "@" with text on both sides and no spaces: an address, not a name like "Work @ Acme".
const EMAIL_LIKE = /^[^\s@]+@[^\s@]+$/;

type MigrationNetwork = Network & { buyTezUrl?: string; rpcUrl: string };
type MigrationContact = { pkh: string; network?: string | undefined; [key: string]: unknown };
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
  protocolSettings?: Record<
    string,
    {
      maxSlashingPeriod?: number;
      unstakeFinalizationDelay?: number;
      consensusRightsDelay?: number;
    }
  >;
};

type MigrationAccount = {
  type: string;
  label?: unknown;
  curve?: string;
  derivationPath?: string;
  derivationPathTemplate?: string | undefined;
  isVerified?: boolean;
  signInIdentity?: string;
};

type AccountsMigrationState = NonNullable<PersistedState> & {
  items: MigrationAccount[];
};

type Migration11Network = {
  name: string;
  rpcUrl?: string;
  tzktApiUrl?: string;
  tzktExplorerUrl?: string | undefined;
  buyTezUrl?: string | undefined;
};
type Migration11State = NonNullable<PersistedState> & {
  networks: { current: Migration11Network; available: Migration11Network[] };
  assets?: { accountStates?: Record<string, unknown> };
  protocolSettings?: Record<
    string,
    {
      maxSlashingPeriod?: number;
      unstakeFinalizationDelay?: number;
      consensusRightsDelay?: number;
    }
  >;
};

type Migration12State = NonNullable<PersistedState> & {
  assets?: unknown;
  protocolSettings?: unknown;
  tokens?: unknown;
  multisigs?: {
    items?: { address: { pkh: string }; label?: string }[];
    pendingOperations?: unknown;
    labelsMap?: Record<string, string>;
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isMainState = (value: unknown): value is MainStoreMigrationState => isRecord(value);

const isMigration11State = (value: unknown): value is Migration11State =>
  isRecord(value) && "networks" in value;

const isMigration12State = (value: unknown): value is Migration12State => isRecord(value);

const isAccountsState = (value: unknown): value is AccountsMigrationState =>
  isRecord(value) && Array.isArray(value["items"]);

const asMainState = (state: MigrationState): MainStoreMigrationState => {
  if (!isMainState(state)) {
    throw new Error("Invalid main store migration state");
  }
  return state;
};

const asMigration11State = (state: MigrationState): Migration11State => {
  if (!isMigration11State(state)) {
    throw new Error("Invalid migration 11 state");
  }
  return state;
};

const asMigration12State = (state: MigrationState): Migration12State => {
  if (!isMigration12State(state)) {
    throw new Error("Invalid migration 12 state");
  }
  return state;
};

const asAccountsState = (state: MigrationState): AccountsMigrationState => {
  if (!isAccountsState(state)) {
    throw new Error("Invalid accounts migration state");
  }
  return state;
};

const fixMainnetRpc = (network: Migration11Network): Migration11Network =>
  network.name === "mainnet" && network.rpcUrl?.includes("ecadinfra")
    ? { ...network, rpcUrl: "https://rpc.tzbeta.net" }
    : network;

const isOfficialShadownet = (network: Migration11Network) =>
  network.rpcUrl === SHADOWNET.rpcUrl &&
  network.tzktApiUrl === SHADOWNET.tzktApiUrl &&
  network.tzktExplorerUrl === SHADOWNET.tzktExplorerUrl &&
  network.buyTezUrl === SHADOWNET.buyTezUrl;

const migrateNetworkRpc = (network: MigrationNetwork): MigrationNetwork => {
  if (network.name === "mainnet") {
    return { ...network, rpcUrl: "https://mainnet.tezos.ecadinfra.com" };
  }
  if (network.name === "ghostnet") {
    return { ...network, rpcUrl: "https://ghostnet.tezos.ecadinfra.com" };
  }
  return network;
};

export const mainStoreMigrations: MigrationManifest = {
  0: state => {
    const mainState = asMainState(state);
    return {
      ...mainState,
      multisigs: {
        ...mainState.multisigs,
        labelsMap: {},
      },
    };
  },
  1: state => ({
    ...asMainState(state),
    announcement: announcementsInitialState,
  }),
  2: identity,
  3: state => {
    const mainState = asMainState(state);
    let updatedGhostnet = false;
    const available = mainState.networks.available.map(network => {
      if (!updatedGhostnet && network.name === "ghostnet") {
        updatedGhostnet = true;
        return { ...network, buyTezUrl: "https://faucet.ghostnet.teztnets.com/" };
      }
      return network;
    });
    const current =
      mainState.networks.current.name === "ghostnet"
        ? { ...mainState.networks.current, buyTezUrl: "https://faucet.ghostnet.teztnets.com/" }
        : mainState.networks.current;
    return {
      ...mainState,
      networks: {
        ...mainState.networks,
        current,
        available,
      },
    };
  },
  4: identity,
  5: state => {
    const mainState = asMainState(state);
    const { tez: _removed, ...restTransfers } = mainState.assets.transfers;
    return {
      ...mainState,
      assets: {
        ...mainState.assets,
        transfers: restTransfers,
      },
    };
  },
  6: async state => {
    const mainState = asMainState(state);
    const implicitAccounts: [string, MigrationContact][] = Object.values(mainState.contacts)
      .filter(contact => isValidImplicitPkh(contact.pkh))
      .map(contact => [contact.pkh, { ...contact, network: undefined }]);

    const contracts = Object.values(mainState.contacts).filter(contact =>
      isValidContractPkh(contact.pkh)
    );
    const contractsWithNetworks = new Map<string, string>();
    if (contracts.length > 0) {
      const contractPkhs = contracts.map(contact => contact.pkh);
      const { getNetworksForContracts } = await import("@maroni/multisig");
      // Retired indexers must not delay wallet recovery or discard the contacts.
      const l1Networks = mainState.networks.available.filter(
        network => !isEtherlinkMichelson(network)
      );
      const lookups = await Promise.allSettled(
        l1Networks.map(async network =>
          withTimeout(
            async () => getNetworksForContracts([network], contractPkhs),
            LEGACY_CONTACT_LOOKUP_TIMEOUT_MS
          )
        )
      );
      for (const lookup of lookups) {
        if (lookup.status === "fulfilled") {
          for (const [pkh, network] of lookup.value) {
            contractsWithNetworks.set(pkh, network);
          }
        }
      }
    }
    const contractAccounts: [string, MigrationContact][] = contracts.map(contact => [
      contact.pkh,
      { ...contact, network: contractsWithNetworks.get(contact.pkh) },
    ]);

    return {
      ...mainState,
      contacts: Object.fromEntries([...implicitAccounts, ...contractAccounts]),
    };
  },
  7: state => {
    const mainState = asMainState(state);
    const {
      blockLevel,
      balances: _balances,
      delegationLevels: _delegationLevels,
      ...restAssets
    } = mainState.assets;
    return {
      ...mainState,
      assets: {
        ...restAssets,
        accountStates: {},
        block: { level: blockLevel },
      },
    };
  },
  8: identity,
  9: state => {
    const mainState = asMainState(state);
    return {
      ...mainState,
      networks: {
        ...mainState.networks,
        current: migrateNetworkRpc(mainState.networks.current),
        available: mainState.networks.available.map(migrateNetworkRpc),
      },
    };
  },
  10: identity,
  // ghostnet and the ecadinfra RPCs were shut down in May 2026 — move users to
  // shadownet and the tzbeta mainnet RPC
  11: state => {
    const migrationState = asMigration11State(state);
    const existingShadownet = migrationState.networks.available.find(n => n.name === "shadownet");
    let customShadownetName: string | undefined;
    let renamedAvailable = migrationState.networks.available;

    if (existingShadownet && !isOfficialShadownet(existingShadownet)) {
      const existingNames = new Set(migrationState.networks.available.map(n => n.name));
      let candidate = "shadownet (custom)";
      let suffix = 2;
      while (existingNames.has(candidate)) {
        candidate = `shadownet (custom ${suffix++})`;
      }
      customShadownetName = candidate;
      renamedAvailable = migrationState.networks.available.map(network =>
        network === existingShadownet ? { ...network, name: candidate } : network
      );
    }

    const hasOfficialShadownet = renamedAvailable.some(n => n.name === "shadownet");
    const migratedAvailable = renamedAvailable.flatMap(network => {
      if (network.name === "ghostnet") {
        return hasOfficialShadownet ? [] : [SHADOWNET];
      }
      return [fixMainnetRpc(network)];
    });
    const available =
      customShadownetName && !migratedAvailable.some(n => n.name === "shadownet")
        ? [...migratedAvailable, SHADOWNET]
        : migratedAvailable;

    let current: Migration11Network;
    let nextAssets = migrationState.assets;
    if (migrationState.networks.current.name === "ghostnet") {
      current = SHADOWNET;
      if (migrationState.assets) {
        nextAssets = { ...migrationState.assets, accountStates: {} };
      }
    } else if (migrationState.networks.current.name === "shadownet" && customShadownetName) {
      current = { ...migrationState.networks.current, name: customShadownetName };
    } else {
      current = fixMainnetRpc(migrationState.networks.current);
    }

    let nextProtocolSettings = migrationState.protocolSettings;
    if (migrationState.protocolSettings) {
      const migratedSettings: NonNullable<Migration11State["protocolSettings"]> = {};
      for (const [networkName, settings] of Object.entries(migrationState.protocolSettings)) {
        if (networkName === "ghostnet") {
          continue;
        }
        const consensusRightsDelay = settings.consensusRightsDelay ?? 2;
        const unstakeFinalizationDelay =
          settings.unstakeFinalizationDelay ??
          (settings.maxSlashingPeriod !== undefined
            ? settings.maxSlashingPeriod + consensusRightsDelay
            : 4);
        migratedSettings[networkName] = {
          unstakeFinalizationDelay,
          consensusRightsDelay,
        };
      }
      if (!("shadownet" in migratedSettings)) {
        migratedSettings["shadownet"] = {
          unstakeFinalizationDelay: 4,
          consensusRightsDelay: 2,
        };
      }
      nextProtocolSettings = migratedSettings;
    }

    return {
      ...migrationState,
      networks: {
        ...migrationState.networks,
        available,
        current,
      },
      ...(nextAssets !== undefined ? { assets: nextAssets } : {}),
      ...(nextProtocolSettings !== undefined ? { protocolSettings: nextProtocolSettings } : {}),
    };
  },
  // Polled server state (assets, protocolSettings, tokens, multisig items & pendingOperations)
  // moved from Redux to TanStack Query; preserve any custom multisig labels in labelsMap.
  12: state => {
    const {
      assets: _assets,
      protocolSettings: _protocolSettings,
      tokens: _tokens,
      ...rest
    } = asMigration12State(state);

    if (!rest.multisigs) {
      return rest;
    }

    const labelsMap: Record<string, string> = { ...rest.multisigs.labelsMap };
    for (const item of rest.multisigs.items ?? []) {
      if (item.label) {
        labelsMap[item.address.pkh] = item.label;
      }
    }

    return {
      ...rest,
      multisigs: { labelsMap },
    };
  },
  13: identity,
};

export const accountsMigrations: MigrationManifest = {
  0: identity,
  1: identity,
  2: state => {
    const accountsState = asAccountsState(state);
    return {
      ...accountsState,
      items: accountsState.items.map(account =>
        account.type === "secret_key" ? { ...account, curve: "ed25519" } : account
      ),
    };
  },
  3: identity,
  4: state => {
    const accountsState = asAccountsState(state);
    return {
      ...accountsState,
      items: accountsState.items.map(account => {
        if (account.type === "ledger" && !account.derivationPathTemplate) {
          let derivationPathTemplate: string | undefined;
          if (account.derivationPath === "44'/1729'/0'/0'") {
            derivationPathTemplate = "44'/1729'/?'/0'";
          } else if (account.derivationPath === "44'/1729'/0'/0'/0'") {
            derivationPathTemplate = "44'/1729'/?'/0'/0'";
          }
          return { ...account, derivationPathTemplate };
        }
        return account;
      }),
    };
  },
  5: identity,
  6: identity,
  7: identity,
  8: state => {
    const accountsState = asAccountsState(state);
    return {
      ...accountsState,
      items: accountsState.items.map(account =>
        account.type === "mnemonic" ? { ...account, isVerified: true } : account
      ),
    };
  },
  9: identity,
  10: identity,
  // Social accounts now keep their sign-in identity apart from the label. Onboarding set the label
  // to the email when there was one, so an unrenamed label that looks like an email is it. Renamed
  // accounts get theirs back on their next sign-in.
  13: state => {
    const accountsState = asAccountsState(state);
    return {
      ...accountsState,
      items: accountsState.items.map(account =>
        account.type === "social" &&
        account.signInIdentity === undefined &&
        typeof account.label === "string" &&
        EMAIL_LIKE.test(account.label)
          ? { ...account, signInIdentity: account.label }
          : account
      ),
    };
  },
};

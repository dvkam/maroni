import { type Network, type RawPkh } from "@maroni/tezos";

export const POLLING_QUERY_KEYS = [
  "accountStates",
  "bakers",
  "latestBlock",
  "conversionRate",
  "multisigs",
  "pendingOperations",
  "protocolSettings",
  "tokenBalances",
  "unstakeRequests",
] as const;

export type PollingQueryKeyRoot = (typeof POLLING_QUERY_KEYS)[number];

export const PERSISTABLE_QUERY_KEYS = [
  ...POLLING_QUERY_KEYS,
  "tokens",
  "tokenTransfers",
  "operations",
] as const;

export type PersistableQueryKeyRoot = (typeof PERSISTABLE_QUERY_KEYS)[number];

export const isPollingQueryKey = (queryKey: readonly unknown[]): boolean => {
  const root = queryKey[0];
  return typeof root === "string" && (POLLING_QUERY_KEYS as readonly string[]).includes(root);
};

export const isPersistableQueryKey = (queryKey: readonly unknown[]): boolean => {
  const root = queryKey[0];
  return typeof root === "string" && (PERSISTABLE_QUERY_KEYS as readonly string[]).includes(root);
};

export const queryKeys = {
  accountStates: (network: Pick<Network, "name">) => ["accountStates", network.name] as const,
  // not persisted: derived from the latest accounts response, see deriveAccountSignals
  accountSignals: (network: Pick<Network, "name">) => ["accountSignals", network.name] as const,
  bakers: (network: Pick<Network, "name">) => ["bakers", network.name] as const,
  latestBlock: (network: Pick<Network, "name">) => ["latestBlock", network.name] as const,
  conversionRate: () => ["conversionRate"] as const,
  multisigs: (network: Pick<Network, "name">) => ["multisigs", network.name] as const,
  pendingOperations: (network: Pick<Network, "name">) =>
    ["pendingOperations", network.name] as const,
  protocolSettings: (network: Pick<Network, "name">) => ["protocolSettings", network.name] as const,
  tokenBalances: (network: Pick<Network, "name">) => ["tokenBalances", network.name] as const,
  unstakeRequests: (network: Pick<Network, "name">) => ["unstakeRequests", network.name] as const,
  tokens: (network: Pick<Network, "name">) => ["tokens", network.name] as const,
  tokenTransfers: (network: Pick<Network, "name">) => ["tokenTransfers", network.name] as const,
  operations: (network: Pick<Network, "name" | "tzktApiUrl">, addresses: RawPkh[]) =>
    ["operations", network.name, network.tzktApiUrl, addresses] as const,
  pollingStatus: () => ["pollingStatus"] as const,
  refetchTrigger: () => ["refetchTrigger"] as const,
} as const;

import { type EtherlinkMichelsonNetwork, type Network, type TezosL1Network } from "./types";

export const MAINNET: TezosL1Network = {
  name: "mainnet",
  // the previous default (mainnet.tezos.ecadinfra.com) was shut down along with ghostnet
  rpcUrl: "https://rpc.tzbeta.net",
  tzktApiUrl: "https://api.mainnet.tzkt.io",
  tzktExplorerUrl: "https://tzkt.io",
  buyTezUrl: "https://widget.wert.io",
  chainId: "NetXdQprcVkpaWU",
};

export const SHADOWNET: TezosL1Network = {
  name: "shadownet",
  rpcUrl: "https://rpc.shadownet.teztnets.com",
  tzktApiUrl: "https://api.shadownet.tzkt.io",
  tzktExplorerUrl: "https://shadownet.tzkt.io",
  buyTezUrl: "https://faucet.shadownet.teztnets.com/",
  chainId: "NetXsqzbfFenSTS",
};

/**
 * Ghostnet was sunset in May 2026 — use {@link SHADOWNET} instead.
 * Kept only as a test fixture and for the persisted-state migration;
 * not part of {@link DefaultNetworks} anymore.
 */
export const GHOSTNET: TezosL1Network = {
  name: "ghostnet",
  rpcUrl: "https://ghostnet.tezos.ecadinfra.com",
  tzktApiUrl: "https://api.ghostnet.tzkt.io",
  tzktExplorerUrl: "https://ghostnet.tzkt.io",
  buyTezUrl: "https://faucet.ghostnet.teztnets.com/",
};

export const isEtherlinkMichelson = (network: Network): network is EtherlinkMichelsonNetwork =>
  network.kind === "etherlink-michelson";

export const EtherlinkMichelsonNetworks: readonly EtherlinkMichelsonNetwork[] = [
  {
    kind: "etherlink-michelson",
    name: "etherlink-michelson-mainnet",
    label: "Etherlink Michelson Mainnet",
    rpcUrl: "https://michelson.etherlink.mainnet.octez.io",
    chainId: "NetXohUVN5QWR4f",
    evmRpcUrl: "https://node.mainnet.etherlink.com",
    evmChainId: "0xa729",
  },
  {
    kind: "etherlink-michelson",
    name: "etherlink-michelson-shadownet",
    label: "Etherlink Michelson Shadownet",
    rpcUrl: "https://michelson.etherlink.shadownet.octez.io",
    chainId: "NetXtLrzvQDobza",
    evmRpcUrl: "https://node.shadownet.etherlink.com",
    evmChainId: "0x1f34f",
  },
];

export const getEtherlinkMichelsonNetwork = (name: Network["name"]) =>
  EtherlinkMichelsonNetworks.find(network => network.name === name);

export const networkSelectionId = (network: Network): string =>
  JSON.stringify([network.kind ?? "tezos-l1", network.name]);

export const networkLabel = (network: Network) =>
  isEtherlinkMichelson(network) ? network.label : network.name;

export const requireTzktApiUrl = (network: Network): string => {
  if (isEtherlinkMichelson(network)) {
    throw new Error("TzKT is unavailable on Etherlink Michelson.");
  }
  return network.tzktApiUrl;
};

export const DefaultNetworks: TezosL1Network[] = [MAINNET, SHADOWNET];

export const isDefault = (network: Network) =>
  isEtherlinkMichelson(network)
    ? EtherlinkMichelsonNetworks.some(defaultNetwork => defaultNetwork.name === network.name)
    : DefaultNetworks.some(defaultNetwork => defaultNetwork.name === network.name);

/**
 * The name a person reads for a network: a network of the app by its label capitalised, a
 * network the user added by exactly the name they gave it.
 */
export const networkDisplayName = (network: Network): string => {
  const label = networkLabel(network);
  return isDefault(network) ? label.charAt(0).toUpperCase() + label.slice(1) : label;
};

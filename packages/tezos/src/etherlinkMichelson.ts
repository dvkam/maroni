import { isValidImplicitPkh } from "./Address";
import { getEtherlinkMichelsonNetwork } from "./Network";
import { type EtherlinkMichelsonNetwork } from "./types";

const METADATA_TIMEOUT_MS = 10_000;

export const supportsEtherlinkMichelsonAddress = (address: string): boolean =>
  /^(tz1|tz2|tz3)/.test(address) && isValidImplicitPkh(address);

const readRpc = async (url: string, signal: AbortSignal, data?: object): Promise<unknown> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) {
    abort();
  } else {
    signal.addEventListener("abort", abort, { once: true });
  }
  const timeout = setTimeout(abort, METADATA_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      ...(data && {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      }),
    });
    if (!response.ok) {
      throw new Error(`Etherlink RPC returned HTTP ${response.status}.`);
    }
    return await response.json();
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
};

const requireReadTarget = (network: EtherlinkMichelsonNetwork, address: string) => {
  const preset = getEtherlinkMichelsonNetwork(network.name);
  if (!preset) {
    throw new Error("This Etherlink Michelson network is unavailable.");
  }
  if (!supportsEtherlinkMichelsonAddress(address)) {
    throw new Error("Maroni does not support this account type on Etherlink Michelson.");
  }
  return preset;
};

const isResult = (reply: unknown): reply is { id: number; jsonrpc: "2.0"; result: unknown } =>
  typeof reply === "object" &&
  reply !== null &&
  "id" in reply &&
  typeof reply.id === "number" &&
  "jsonrpc" in reply &&
  reply.jsonrpc === "2.0" &&
  "result" in reply;

export const readEtherlinkMichelsonAlias = async (
  network: EtherlinkMichelsonNetwork,
  address: string,
  abortSignal: AbortSignal
) => {
  const preset = requireReadTarget(network, address);
  const response = await readRpc(preset.evmRpcUrl, abortSignal, [
    { jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] },
    { jsonrpc: "2.0", id: 2, method: "tez_getTezosEthereumAddress", params: [address] },
  ]);
  if (!Array.isArray(response)) {
    return null;
  }
  const values = (response as unknown[]).filter(isResult);
  const chainId = values.find(reply => reply.id === 1)?.result;
  const alias = values.find(reply => reply.id === 2)?.result;
  return chainId === preset.evmChainId &&
    typeof alias === "string" &&
    /^0x[0-9a-f]{40}$/i.test(alias)
    ? alias
    : null;
};

export const readEtherlinkMichelsonBalance = async (
  network: EtherlinkMichelsonNetwork,
  address: string,
  abortSignal: AbortSignal
): Promise<string> => {
  const preset = requireReadTarget(network, address);
  const chainId = await readRpc(`${preset.rpcUrl}/chains/main/chain_id`, abortSignal);
  if (chainId !== preset.chainId) {
    throw new Error("The Etherlink RPC is serving a different network.");
  }
  const balance = await readRpc(
    `${preset.rpcUrl}/chains/main/blocks/head/context/contracts/${address}/balance`,
    abortSignal
  );
  if (typeof balance !== "string" || !/^\d{1,20}$/.test(balance)) {
    throw new Error("The Etherlink RPC returned an invalid balance.");
  }
  return balance;
};

import { requireTzktApiUrl } from "./Network";
import { type Network } from "./types";

export type ProtocolSettingsConstants = {
  consensus_rights_delay: number;
  max_slashing_period?: number;
  denunciation_period?: number;
  slashing_delay?: number;
  unstake_finalization_delay?: number;
  tz5_account_enable?: boolean;
};

export const getProtocolSettings = async (network: Network): Promise<ProtocolSettingsConstants> => {
  const { RpcClient } = await import("@taquito/rpc");
  return new RpcClient(network.rpcUrl).getConstants();
};

export const isAccountRevealed = async (pkh: string, network: Network): Promise<boolean> => {
  const url = `${requireTzktApiUrl(network)}/v1/accounts/${pkh}?select.fields=type,revealed`;
  const response = await fetch(url);
  const data: unknown = await response.json();
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const type = "type" in data ? data.type : undefined;
  const revealed = "revealed" in data ? data.revealed : undefined;
  return type !== "empty" && revealed === true;
};

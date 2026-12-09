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

const isProtocolSettingsConstants = (value: unknown): value is ProtocolSettingsConstants =>
  typeof value === "object" &&
  value !== null &&
  "consensus_rights_delay" in value &&
  typeof value.consensus_rights_delay === "number";

// A bare GET is a CORS "simple" request, so the browser skips the OPTIONS preflight that the
// Taquito RPC client's JSON content-type header would trigger on every call.
export const getProtocolSettings = async (network: Network): Promise<ProtocolSettingsConstants> => {
  const response = await fetch(
    `${network.rpcUrl.replace(/\/+$/, "")}/chains/main/blocks/head/context/constants`
  );
  if (!response.ok) {
    throw new Error(`Failed to fetch protocol constants: ${response.status}`);
  }
  const constants: unknown = await response.json();
  if (!isProtocolSettingsConstants(constants)) {
    throw new Error("Unexpected protocol constants response");
  }
  return constants;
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

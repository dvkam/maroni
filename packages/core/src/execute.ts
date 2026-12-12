import { type TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";
import { DefaultNetworks, networkDisplayName } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { type EstimatedAccountOperations } from "./AccountOperations";

// What the user is told when operations would be sent on another network than the one they were
// prepared on. It says that nothing was sent, because the check runs before anything is signed.
const networkMismatchMessage = (
  preparedOn: string,
  sentOn: string | undefined,
  dAppName: string | undefined
): string => {
  const sending = sentOn === undefined ? "on another network" : `on ${sentOn}`;
  const next =
    dAppName === undefined
      ? "Close this and prepare it again."
      : `Ask ${dAppName} to send it again.`;
  return `This was prepared on ${preparedOn}, but it is being sent ${sending}. Nothing was sent. ${next}`;
};

/**
 * Thrown by `executeOperations` when the toolkit it is given does not point to the node of the
 * network the operations were estimated on. Its message already tells the user what to do, so
 * callers show it as it is, without generic advice of their own.
 */
export class NetworkMismatchError extends CustomError {
  /** The display name of the network, as the message says it. */
  readonly preparedOn: string;
  // Undefined when the node the toolkit points to is not one of the default networks.
  readonly sentOn: string | undefined;

  constructor(preparedOn: string, sentOn: string | undefined, dAppName?: string) {
    super(networkMismatchMessage(preparedOn, sentOn, dAppName));
    this.name = "NetworkMismatchError";
    this.preparedOn = preparedOn;
    this.sentOn = sentOn;
  }

  /** The same refusal, worded for a request that a dApp sent: only the dApp can send it again. */
  forDApp(dAppName: string): NetworkMismatchError {
    return new NetworkMismatchError(this.preparedOn, this.sentOn, dAppName);
  }
}

// The same node may be written with or without a trailing slash, or with a host in capitals.
const normalizeRpcUrl = (url: string): string => {
  try {
    return new URL(url).href.replace(/\/+$/, "");
  } catch {
    return url;
  }
};

/**
 * Signs and sends operations with the given toolkit.
 *
 * It refuses, before anything is signed and without asking any node, a toolkit that does not
 * point to the node of the network the operations were estimated on. Fees, counters and even
 * what a destination means differ between networks.
 */
export const executeOperations = async (
  operations: EstimatedAccountOperations,
  tezosToolkit: TezosToolkit
): Promise<BatchWalletOperation> => {
  const toolkitRpcUrl = normalizeRpcUrl(tezosToolkit.rpc.getRpcUrl());
  if (toolkitRpcUrl !== normalizeRpcUrl(operations.network.rpcUrl)) {
    const sentOn = DefaultNetworks.find(
      network => normalizeRpcUrl(network.rpcUrl) === toolkitRpcUrl
    );
    throw new NetworkMismatchError(
      networkDisplayName(operations.network),
      sentOn === undefined ? undefined : networkDisplayName(sentOn)
    );
  }

  // ./helpers (and the Taquito/Michelson code it needs) is loaded on first use, not with the app.
  const { operationsToWalletParams } = await import("./helpers");
  const params = operationsToWalletParams(operations);

  // For unrevealed tz4 (BLS) accounts, Taquito's PrepareProvider automatically
  // prepends a reveal operation with Proof of Possession via signer.provePossession().
  return tezosToolkit.wallet.batch(params).send();
};

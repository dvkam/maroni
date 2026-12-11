import { type Network, TEZ, TEZ_DECIMALS, makeToolkit } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import { BigNumber } from "bignumber.js";

import { isRecord, isUnnamedEntrypointCall } from "./micheline";
import { type TokenMovement, readTokenTransfers } from "./tokenTransfers";
import { type SimulatedBalanceDelta } from "./types";
import { type AccountOperations } from "../AccountOperations";

// The same placeholder Taquito's own estimator sends: the node skips the signature check for
// a simulation, but the field has to hold a well-formed signature.
export const STUB_SIGNATURE =
  "edsigtkpiSSschcaCt9pUVrpNPf7TTcgvgDEDD6NCEHMy8NNQJCGnMfLZzYoQj74yLjo9wx6MPVV29CvVzgi7qEcEUok3k7AuMg";

const incomplete = () => new CustomError("The simulation did not return a complete result.");

// A balance change in mutez. Far more digits than all tez in existence, and few enough that a
// value like "1e9999999" is refused instead of expanded.
const MUTEZ = /^-?\d{1,30}$/;

/**
 * The token transfers a transaction asks a contract for, if it is a call of `transfer`.
 *
 * Throws for a call of `default` with a `Left` or `Right` value: it may be a transfer that
 * cannot be recognised, and a list without it would be incomplete.
 */
const readTokenMovements = (transaction: Record<string, unknown>): TokenMovement[] => {
  const { destination, parameters } = transaction;
  if (!isRecord(parameters)) {
    return [];
  }
  const { entrypoint, value } = parameters;
  if (isUnnamedEntrypointCall(entrypoint, value)) {
    throw incomplete();
  }
  if (typeof destination !== "string" || entrypoint !== "transfer") {
    return [];
  }
  return readTokenTransfers(destination, value) ?? [];
};

const requireApplied = (result: unknown): Record<string, unknown> => {
  if (!isRecord(result) || result["status"] !== "applied") {
    throw new CustomError("The operation would not succeed.");
  }
  return result;
};

/**
 * Turns the node's answer to a simulation into what changes for `owner`: tez moved and burned
 * (the network fee is left out, a simulation does not set a real one) and tokens transferred.
 *
 * Throws unless every operation, including the ones contracts make in turn, was applied and
 * could be read.
 */
export const readBalanceChanges = (response: unknown, owner: string): SimulatedBalanceDelta[] => {
  if (!isRecord(response) || !Array.isArray(response["contents"])) {
    throw incomplete();
  }
  let tez = BigNumber(0);
  const tokens = new Map<string, { movement: TokenMovement; total: BigNumber }>();

  const addTez = (result: Record<string, unknown>) => {
    const updates = result["balance_updates"];
    for (const update of Array.isArray(updates) ? updates : []) {
      if (isRecord(update) && update["kind"] === "contract" && update["contract"] === owner) {
        const change = String(update["change"]);
        if (!MUTEZ.test(change)) {
          throw incomplete();
        }
        tez = tez.plus(BigNumber(change));
      }
    }
  };

  const addTokens = (transaction: Record<string, unknown>) => {
    for (const movement of readTokenMovements(transaction)) {
      const key = `${movement.contract}:${movement.tokenId}`;
      const entry = tokens.get(key) ?? { movement, total: BigNumber(0) };
      tokens.set(key, entry);
      // Compared with the entrypoint: a ledger keyed by address keeps tokens sent to
      // `owner%foo` under that value, not under the owner's own address.
      if (movement.from.key === owner) {
        entry.total = entry.total.minus(movement.amount);
      }
      if (movement.to.key === owner) {
        entry.total = entry.total.plus(movement.amount);
      }
    }
  };

  for (const content of response["contents"]) {
    const metadata = isRecord(content) ? content["metadata"] : undefined;
    if (!isRecord(content) || !isRecord(metadata)) {
      throw incomplete();
    }
    addTez(requireApplied(metadata["operation_result"]));
    if (content["kind"] === "transaction") {
      addTokens(content);
    }
    const internals = metadata["internal_operation_results"];
    for (const internal of Array.isArray(internals) ? internals : []) {
      if (!isRecord(internal)) {
        throw incomplete();
      }
      addTez(requireApplied(internal["result"]));
      if (internal["kind"] === "transaction") {
        addTokens(internal);
      }
    }
  }

  if (tez.isNaN()) {
    throw incomplete();
  }
  const changes: SimulatedBalanceDelta[] = [];
  if (!tez.isZero()) {
    changes.push({ kind: "tez", symbol: TEZ, delta: tez.toFixed(), decimals: TEZ_DECIMALS });
  }
  for (const { movement, total } of tokens.values()) {
    if (!total.isZero()) {
      changes.push({
        kind: movement.kind,
        // The caller knows the token's name and decimals; the chain does not say.
        symbol: "",
        contract: movement.contract,
        tokenId: movement.tokenId,
        delta: total.toFixed(),
        decimals: 0,
      });
    }
  }
  return changes;
};

/**
 * Asks the node what the operations would do, without signing anything.
 *
 * Follows Taquito's estimator: prepare the batch, then `simulate_operation` with a placeholder
 * signature. Taquito's `prepare.toPreapply` is not usable here, it asks the signer to sign.
 */
export const simulateOperations = async (
  operations: AccountOperations,
  network: Network
): Promise<SimulatedBalanceDelta[]> => {
  const [toolkit, { operationsToBatchParams }] = await Promise.all([
    makeToolkit({ type: "fake", signer: operations.signer, network }),
    import("../helpers"),
  ]);
  const prepared = await toolkit.prepare.batch(operationsToBatchParams(operations));
  const { branch, contents } = toolkit.prepare.toForge(prepared);
  const response: unknown = await toolkit.rpc.simulateOperation({
    operation: { branch, contents, signature: STUB_SIGNATURE },
    // oxlint-disable-next-line camelcase -- the RPC's field name
    chain_id: await toolkit.rpc.getChainId(),
  });
  return readBalanceChanges(response, operations.sender.address.pkh);
};

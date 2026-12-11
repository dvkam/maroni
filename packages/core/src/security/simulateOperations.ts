import { type Network, TEZ, TEZ_DECIMALS, makeToolkit } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import { BigNumber } from "bignumber.js";

import { isRecord, pairLeaves, readAddress, readNat } from "./micheline";
import { type SimulatedBalanceDelta } from "./types";
import { type AccountOperations } from "../AccountOperations";

// The same placeholder Taquito's own estimator sends: the node skips the signature check for
// a simulation, but the field has to hold a well-formed signature.
export const STUB_SIGNATURE =
  "edsigtkpiSSschcaCt9pUVrpNPf7TTcgvgDEDD6NCEHMy8NNQJCGnMfLZzYoQj74yLjo9wx6MPVV29CvVzgi7qEcEUok3k7AuMg";

const incomplete = () => new CustomError("The simulation did not return a complete result.");

type TokenMovement = {
  readonly kind: "fa1.2" | "fa2";
  readonly contract: string;
  readonly tokenId: string;
  readonly from: string;
  readonly to: string;
  readonly amount: BigNumber;
};

// FA2: a list of `Pair from [Pair to (Pair token_id amount), ...]`.
const readFa2Transfers = (contract: string, value: unknown[]): TokenMovement[] | undefined => {
  const movements: TokenMovement[] = [];
  for (const item of value) {
    const parts = isRecord(item) && item["prim"] === "Pair" ? item["args"] : item;
    if (!Array.isArray(parts) || parts.length !== 2 || !Array.isArray(parts[1])) {
      return undefined;
    }
    const from = readAddress(parts[0]);
    for (const transfer of parts[1]) {
      const leaves = pairLeaves(transfer);
      const to = readAddress(leaves[0]);
      const tokenId = readNat(leaves[1]);
      const amount = readNat(leaves[2]);
      if (
        leaves.length !== 3 ||
        from === undefined ||
        to === undefined ||
        tokenId === undefined ||
        amount === undefined
      ) {
        return undefined;
      }
      movements.push({ kind: "fa2", contract, tokenId: tokenId.toFixed(), from, to, amount });
    }
  }
  return movements;
};

// FA1.2: `Pair from (Pair to value)`.
const readFa12Transfer = (contract: string, value: unknown): TokenMovement[] | undefined => {
  const leaves = pairLeaves(value);
  const from = readAddress(leaves[0]);
  const to = readAddress(leaves[1]);
  const amount = readNat(leaves[2]);
  if (leaves.length !== 3 || from === undefined || to === undefined || amount === undefined) {
    return undefined;
  }
  return [{ kind: "fa1.2", contract, tokenId: "0", from, to, amount }];
};

/** The token transfers a transaction asks a contract for, if it is a call of `transfer`. */
const readTokenMovements = (transaction: Record<string, unknown>): TokenMovement[] => {
  const { destination, parameters } = transaction;
  if (
    typeof destination !== "string" ||
    !isRecord(parameters) ||
    parameters["entrypoint"] !== "transfer"
  ) {
    return [];
  }
  const { value } = parameters;
  const fa2 = Array.isArray(value) ? readFa2Transfers(destination, value) : undefined;
  // A `transfer` entrypoint with another shape belongs to something that is not a token.
  return fa2 ?? readFa12Transfer(destination, value) ?? [];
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
 * Throws unless every operation, including the ones contracts make in turn, was applied.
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
        tez = tez.plus(BigNumber(String(update["change"])));
      }
    }
  };

  const addTokens = (transaction: Record<string, unknown>) => {
    for (const movement of readTokenMovements(transaction)) {
      const key = `${movement.contract}:${movement.tokenId}`;
      const entry = tokens.get(key) ?? { movement, total: BigNumber(0) };
      tokens.set(key, entry);
      if (movement.from === owner) {
        entry.total = entry.total.minus(movement.amount);
      }
      if (movement.to === owner) {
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

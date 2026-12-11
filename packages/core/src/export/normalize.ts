import { type RawTzktTokenTransfer, type TzktStreamOperation } from "@maroni/tzkt";
import { BigNumber } from "bignumber.js";

import { TEZ_SYMBOL, isNativeCurrencyName, tokenIdentifier } from "./assets";
import { type AccountHistory } from "./streamOperations";
import { type ExportRecord } from "./types";

const TEZ_DECIMALS = 6;
// Token metadata outside this range is a mistake or an attack; scaling by it is a guess.
const MAX_TOKEN_DECIMALS = 36;
const WHOLE_NUMBER = /^\d+$/;

type Movement = Pick<ExportRecord, "kind" | "direction" | "amount" | "counterparty">;
type Fees = Pick<ExportRecord, "feeXtz" | "bakerFeeXtz" | "storageFeeXtz">;
type Owned = ReadonlySet<string>;

const NO_FEES: Fees = { feeXtz: "0", bakerFeeXtz: "0", storageFeeXtz: "0" };

const fromMutez = (mutez: number | undefined): string =>
  new BigNumber(mutez ?? 0).shiftedBy(-TEZ_DECIMALS).toFixed();

// Orders by UTF-16 code units, which is the same on every machine whatever its locale.
const compareText = (a: string, b: string): number => {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
};

// TzKT passes contract metadata through as the contract wrote it, so any field can have any type.
const metadataField = (metadata: unknown, key: string): unknown =>
  typeof metadata === "object" && metadata !== null && key in metadata
    ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- any object can be read by key; the value stays unknown
      (metadata as Record<string, unknown>)[key]
    : undefined;

const metadataText = (metadata: unknown, key: string): string | undefined => {
  const value = metadataField(metadata, key);
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
};

const decimalsOf = (metadata: unknown): number | undefined => {
  const value = metadataField(metadata, "decimals");
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !WHOLE_NUMBER.test(text)) {
    return undefined;
  }
  const decimals = Number(text);
  return decimals <= MAX_TOKEN_DECIMALS ? decimals : undefined;
};

// A token amount in whole tokens when its decimals are usable, otherwise as recorded on chain
// and marked as such.
const tokenAmount = (
  transfer: RawTzktTokenTransfer
): Pick<ExportRecord, "amount" | "amountUnit"> => {
  const decimals = decimalsOf(transfer.token.metadata);
  if (decimals === undefined || !WHOLE_NUMBER.test(transfer.amount)) {
    return { amount: transfer.amount, amountUnit: "base_units" };
  }
  return {
    amount: new BigNumber(transfer.amount).shiftedBy(-decimals).toFixed(),
    amountUnit: "asset",
  };
};

const tokenSymbol = (transfer: RawTzktTokenTransfer): string => {
  const { token } = transfer;
  const label =
    metadataText(token.metadata, "symbol") ??
    metadataText(token.metadata, "name") ??
    token.contract.address;
  // A token never appears under tez's own name.
  return isNativeCurrencyName(label)
    ? tokenIdentifier(token.contract.address, token.tokenId)
    : label;
};

/** Which way a movement goes for the wallet, or null when the wallet is on neither side. */
const directionOf = (
  from: string | undefined,
  to: string | undefined,
  owned: Owned
): "in" | "out" | "self" | null => {
  const fromOwned = from !== undefined && owned.has(from);
  const toOwned = to !== undefined && owned.has(to);
  if (fromOwned && toOwned) {
    return "self";
  }
  if (fromOwned) {
    return "out";
  }
  return toOwned ? "in" : null;
};

// The other side of a movement, as seen from the wallet.
const counterpartyOf = (
  from: string | undefined,
  to: string | undefined,
  owned: Owned
): string | null => {
  const fromOwned = from !== undefined && owned.has(from);
  return (fromOwned ? to : from) ?? null;
};

const initiatorOf = (operation: TzktStreamOperation): string | undefined =>
  "initiator" in operation ? (operation.initiator?.address ?? undefined) : undefined;

// The protocol charges storage and allocation to the account that signed the operation group,
// which TzKT names as the initiator of an internal operation and as the sender of any other.
const signerOf = (operation: TzktStreamOperation): string =>
  initiatorOf(operation) ?? operation.sender.address;

const isInternal = (operation: TzktStreamOperation): boolean =>
  initiatorOf(operation) !== undefined;

// An internal operation carries the counter of the operation that caused it, so hash and
// counter name the operation its signer submitted.
const signedOperationKey = (operation: TzktStreamOperation): string =>
  `${operation.hash}#${operation.counter}`;

// TzKT reports storage and allocation fees also for operations that did not apply, but only an
// applied operation burns them.
const burnsOf = (operation: TzktStreamOperation): BigNumber =>
  operation.status === "applied"
    ? new BigNumber(operation.storageFee ?? 0).plus(operation.allocationFee ?? 0)
    : new BigNumber(0);

const toFees = (baker: BigNumber, storage: BigNumber): Fees => ({
  feeXtz: baker.plus(storage).shiftedBy(-TEZ_DECIMALS).toFixed(),
  bakerFeeXtz: baker.shiftedBy(-TEZ_DECIMALS).toFixed(),
  storageFeeXtz: storage.shiftedBy(-TEZ_DECIMALS).toFixed(),
});

// What a transaction moved for the wallet, or null when it moved tez between two other parties.
const transactionMovement = (
  operation: Extract<TzktStreamOperation, { type: "transaction" }>,
  owned: Owned
): Movement | null => {
  const from = operation.sender.address;
  const to = operation.target?.address;
  const direction = directionOf(from, to, owned);
  if (direction === null) {
    return null;
  }
  // Only an applied operation moves anything. The others still cost the baker fee.
  const amount = operation.status === "applied" ? fromMutez(operation.amount) : "0";
  const isCall = operation.parameter !== undefined && amount === "0";
  return {
    kind: isCall ? "contract_call" : "transaction",
    // A call that moves no tez is the wallet paying a fee, or nothing at all for the wallet.
    direction: isCall ? "fee_only" : direction,
    amount,
    counterparty: counterpartyOf(from, to, owned),
  };
};

// What the operation moved for the wallet, apart from fees; null when it moved nothing of the
// wallet's.
const movementOf = (operation: TzktStreamOperation, owned: Owned): Movement | null => {
  const applied = operation.status === "applied";
  switch (operation.type) {
    case "transaction":
      return transactionMovement(operation, owned);
    case "delegation":
      // The delegated balance stays in the account; nothing is transferred.
      return {
        kind: "delegation",
        direction: "fee_only",
        amount: "0",
        counterparty: operation.newDelegate?.address ?? null,
      };
    case "origination": {
      const contract = operation.originatedContract?.address;
      const amount = applied ? fromMutez(operation.contractBalance) : "0";
      // The starting balance of the new contract leaves the account that originated it.
      const direction =
        amount === "0" ? null : directionOf(operation.sender.address, contract, owned);
      return {
        kind: "origination",
        direction: direction ?? "fee_only",
        amount: direction === null ? "0" : amount,
        counterparty: contract ?? null,
      };
    }
    case "reveal":
      return { kind: "reveal", direction: "fee_only", amount: "0", counterparty: null };
    case "stake":
    case "unstake":
      // Staked tez stays the account's own.
      return {
        kind: operation.type,
        direction: "self",
        amount: applied ? fromMutez(operation.amount) : "0",
        counterparty: operation.baker.address,
      };
    case "finalize":
      break;
  }
  return {
    kind: "finalize_unstake",
    direction: "self",
    amount: applied ? fromMutez(operation.amount) : "0",
    counterparty: null,
  };
};

const transferRecord = (
  transfer: RawTzktTokenTransfer,
  owned: Owned,
  place: Pick<ExportRecord, "hash" | "operationId" | "sourceOrder" | "status" | "network">
): ExportRecord | null => {
  const from = transfer.from?.address;
  const to = transfer.to?.address;
  const direction = directionOf(from, to, owned);
  if (direction === null) {
    return null;
  }
  return {
    timestamp: transfer.timestamp,
    level: transfer.level,
    sourceId: transfer.id,
    kind: "token_transfer",
    direction,
    assetSymbol: tokenSymbol(transfer),
    assetContract: transfer.token.contract.address,
    tokenId: transfer.token.tokenId,
    ...tokenAmount(transfer),
    ...NO_FEES,
    counterparty: counterpartyOf(from, to, owned),
    ...place,
  };
};

const compareRecords = (a: ExportRecord, b: ExportRecord): number =>
  compareText(a.timestamp, b.timestamp) ||
  a.level - b.level ||
  compareText(a.hash, b.hash) ||
  a.sourceOrder - b.sourceOrder ||
  a.sourceId - b.sourceId;

/**
 * Turns fetched history into ledger rows, oldest first.
 *
 * Each operation that moved something of the wallet's gives one row; an internal operation
 * between two other parties gives none. Fees go on the row of the operation the wallet signed:
 * its baker fee and the storage and allocation fees of it and of every internal operation it
 * caused. The token transfers an operation caused follow as rows of their own (sourceOrder 1 and
 * up), without fees, and only those that go to or from one of `addresses`.
 */
export const normalizeHistory = (
  history: AccountHistory,
  addresses: readonly string[],
  networkName: string
): ExportRecord[] => {
  const owned = new Set(addresses);
  const records: ExportRecord[] = [];

  // The operation each signer submitted, by hash and counter. TzKT gives each its own counter;
  // should two ever share one, the lowest id wins so that the order of the input does not matter.
  const signedOperations = new Map<string, TzktStreamOperation>();
  for (const operation of history.operations) {
    const key = signedOperationKey(operation);
    const known = signedOperations.get(key);
    if (!isInternal(operation) && (known === undefined || operation.id < known.id)) {
      signedOperations.set(key, operation);
    }
  }
  // Burns of internal operations, added to the row of the operation the wallet signed.
  const internalBurns = new Map<string, BigNumber>();
  for (const operation of history.operations) {
    const key = signedOperationKey(operation);
    if (isInternal(operation) && owned.has(signerOf(operation)) && signedOperations.has(key)) {
      internalBurns.set(key, (internalBurns.get(key) ?? new BigNumber(0)).plus(burnsOf(operation)));
    }
  }

  for (const operation of history.operations) {
    const key = signedOperationKey(operation);
    const internal = isInternal(operation);
    const signed = signedOperations.get(key);
    const operationId = internal ? (signed?.id ?? null) : operation.id;
    const baker = owned.has(operation.sender.address)
      ? new BigNumber(operation.bakerFee ?? 0)
      : new BigNumber(0);
    // An internal operation whose signed operation is not in the export keeps its own burns:
    // its row is the only place for them.
    let storage = owned.has(signerOf(operation)) ? burnsOf(operation) : new BigNumber(0);
    if (internal && signed !== undefined) {
      storage = new BigNumber(0);
    } else if (signed === operation) {
      storage = storage.plus(internalBurns.get(key) ?? 0);
    }
    const paid = !baker.plus(storage).isZero();

    const movement = movementOf(operation, owned);
    if (movement !== null || paid) {
      records.push({
        timestamp: operation.timestamp,
        level: operation.level,
        hash: operation.hash,
        operationId,
        sourceId: operation.id,
        sourceOrder: 0,
        assetSymbol: TEZ_SYMBOL,
        assetContract: null,
        tokenId: null,
        amountUnit: "asset",
        ...(movement ?? {
          kind:
            operation.type === "transaction" && operation.parameter !== undefined
              ? "contract_call"
              : operation.type,
          direction: "fee_only",
          amount: "0",
          counterparty: "target" in operation ? (operation.target?.address ?? null) : null,
        }),
        ...(paid ? toFees(baker, storage) : NO_FEES),
        status: operation.status,
        network: networkName,
      });
    }

    const legs = history.transfersByOperation.get(operation.id) ?? [];
    let order = 0;
    for (const transfer of legs) {
      const record = transferRecord(transfer, owned, {
        hash: operation.hash,
        operationId,
        sourceOrder: order + 1,
        status: operation.status,
        network: networkName,
      });
      if (record !== null) {
        order += 1;
        records.push(record);
      }
    }
  }

  for (const transfer of history.otherTransfers) {
    const record = transferRecord(transfer, owned, {
      hash: "",
      operationId: null,
      sourceOrder: 0,
      // TzKT only lists token transfers that happened.
      status: "applied",
      network: networkName,
    });
    if (record !== null) {
      records.push(record);
    }
  }

  records.sort(compareRecords);
  return records;
};

import { type RawTzktTokenTransfer, type TzktStreamOperation } from "@maroni/tzkt";
import { BigNumber } from "bignumber.js";

import { type AccountHistory } from "./streamOperations";
import { type ExportRecord } from "./types";

const TEZ_DECIMALS = 6;
const TEZ_SYMBOL = "XTZ";
const NO_FEES = { feeXtz: "0", bakerFeeXtz: "0", storageFeeXtz: "0" } as const;

const fromMutez = (mutez: number | undefined): string =>
  new BigNumber(mutez ?? 0).shiftedBy(-TEZ_DECIMALS).toFixed();

const tokenAmount = (transfer: RawTzktTokenTransfer): string => {
  const decimals = Number.parseInt(transfer.token.metadata?.decimals ?? "0", 10);
  const amount = new BigNumber(transfer.amount);
  if (amount.isNaN()) {
    return "0";
  }
  return amount.shiftedBy(Number.isFinite(decimals) ? -decimals : 0).toFixed();
};

const directionOf = (
  from: string | undefined,
  to: string | undefined,
  owned: ReadonlySet<string>
): "in" | "out" | "self" => {
  const fromOwned = from !== undefined && owned.has(from);
  const toOwned = to !== undefined && owned.has(to);
  if (fromOwned && toOwned) {
    return "self";
  }
  return fromOwned ? "out" : "in";
};

// The other side of a movement, as seen from the wallet.
const counterpartyOf = (
  from: string | undefined,
  to: string | undefined,
  owned: ReadonlySet<string>
): string | null => {
  const fromOwned = from !== undefined && owned.has(from);
  return (fromOwned ? to : from) ?? null;
};

// Fees are reported once per operation, on its own row, and only when the wallet paid them.
const feesOf = (operation: TzktStreamOperation, owned: ReadonlySet<string>) => {
  if (!owned.has(operation.sender.address)) {
    return NO_FEES;
  }
  const baker = new BigNumber(operation.bakerFee ?? 0);
  const storage = new BigNumber(operation.storageFee ?? 0).plus(operation.allocationFee ?? 0);
  return {
    feeXtz: baker.plus(storage).shiftedBy(-TEZ_DECIMALS).toFixed(),
    bakerFeeXtz: baker.shiftedBy(-TEZ_DECIMALS).toFixed(),
    storageFeeXtz: storage.shiftedBy(-TEZ_DECIMALS).toFixed(),
  };
};

// What the operation moved, apart from fees.
const movementOf = (
  operation: TzktStreamOperation,
  owned: ReadonlySet<string>
): Pick<ExportRecord, "kind" | "direction" | "amount" | "counterparty"> => {
  // Only an applied operation moves anything. The others still cost the baker fee.
  const applied = operation.status === "applied";
  switch (operation.type) {
    case "transaction": {
      const from = operation.sender.address;
      const to = operation.target?.address;
      const amount = applied ? fromMutez(operation.amount) : "0";
      const isCall = operation.parameter !== undefined && amount === "0";
      return {
        kind: isCall ? "contract_call" : "transaction",
        // A call that moves no tez is the wallet paying a fee, or nothing at all for the wallet.
        direction: isCall ? "fee_only" : directionOf(from, to, owned),
        amount,
        counterparty: counterpartyOf(from, to, owned),
      };
    }
    case "delegation":
      // The delegated balance stays in the account; nothing is transferred.
      return {
        kind: "delegation",
        direction: "fee_only",
        amount: "0",
        counterparty: operation.newDelegate?.address ?? null,
      };
    case "origination":
      return {
        kind: "origination",
        direction: "fee_only",
        amount: "0",
        counterparty: operation.originatedContract?.address ?? null,
      };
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
  owned: ReadonlySet<string>,
  place: Pick<ExportRecord, "hash" | "sourceOrder" | "status" | "network">
): ExportRecord => {
  const from = transfer.from?.address;
  const to = transfer.to?.address;
  const { token } = transfer;
  return {
    timestamp: transfer.timestamp,
    level: transfer.level,
    sourceId: transfer.id,
    kind: "token_transfer",
    direction: directionOf(from, to, owned),
    assetSymbol: token.metadata?.symbol ?? token.metadata?.name ?? token.contract.address,
    assetContract: token.contract.address,
    tokenId: token.tokenId,
    amount: tokenAmount(transfer),
    ...NO_FEES,
    counterparty: counterpartyOf(from, to, owned),
    ...place,
  };
};

const touchesWallet = (transfer: RawTzktTokenTransfer, owned: ReadonlySet<string>) =>
  [transfer.from?.address, transfer.to?.address].some(
    address => address !== undefined && owned.has(address)
  );

const compareRecords = (a: ExportRecord, b: ExportRecord): number =>
  a.timestamp.localeCompare(b.timestamp) ||
  a.level - b.level ||
  a.hash.localeCompare(b.hash) ||
  a.sourceOrder - b.sourceOrder ||
  a.sourceId - b.sourceId;

/**
 * Turns fetched history into ledger rows, oldest first.
 *
 * Each operation gives one row, which carries the fees when one of `addresses` sent it. The
 * token transfers it caused follow as rows of their own (sourceOrder 1 and up), without fees,
 * and only those that go to or from one of `addresses`.
 */
export const normalizeHistory = (
  history: AccountHistory,
  addresses: readonly string[],
  networkName: string
): ExportRecord[] => {
  const owned = new Set(addresses);
  const records: ExportRecord[] = [];

  for (const operation of history.operations) {
    records.push({
      timestamp: operation.timestamp,
      level: operation.level,
      hash: operation.hash,
      sourceId: operation.id,
      sourceOrder: 0,
      assetSymbol: TEZ_SYMBOL,
      assetContract: null,
      tokenId: null,
      ...movementOf(operation, owned),
      ...feesOf(operation, owned),
      status: operation.status,
      network: networkName,
    });

    const legs = (history.transfersByOperation.get(operation.id) ?? []).filter(transfer =>
      touchesWallet(transfer, owned)
    );
    legs.forEach((transfer, index) => {
      records.push(
        transferRecord(transfer, owned, {
          hash: operation.hash,
          sourceOrder: index + 1,
          status: operation.status,
          network: networkName,
        })
      );
    });
  }

  for (const transfer of history.otherTransfers) {
    records.push(
      transferRecord(transfer, owned, {
        hash: "",
        sourceOrder: 0,
        // TzKT only lists token transfers that happened.
        status: "applied",
        network: networkName,
      })
    );
  }

  records.sort(compareRecords);
  return records;
};

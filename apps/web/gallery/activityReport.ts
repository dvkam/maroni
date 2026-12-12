import { type ExportRecord, buildActivityReport } from "@maroni/core";

// The rows the printable report is captured with, as the export's core would write them. The
// worst realistic values on purpose: long, right-to-left and markup-like token names, an amount
// with eighteen decimals, every kind of row, a failed operation, an amount in base units.

const ALICE = "tz1Te4MXuNYxyyuPqmAQdnKwkD8ZgSF9M7d6";
const BAKER = "tz1aRoaRhSpRYvFdyvgWLL6TGyRoGF51wDjM";
const DEX = "KT1QgsqRBXtpBUbtB4er3k7pwxTuSACb62iP";
const USDT = "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o";
const BRIDGED = "KT1VaEsVNiBoA56eToEK6n6BcPgh1tdx9eXi";
const RTL_TOKEN = "KT1K4EwTpbvYN9agJdjpyJm4ZZdhpUNKB3F6";
const NO_METADATA = "KT1AafHA1C1vk959wvHWBispY9Y2f3fxBUUo";
const NEW_CONTRACT = "KT1Hkg5qeNhfwpKW4fXvq7HGZB9z2EnmCCA9";

// A hash shaped like a real one, different for every row.
const hashOf = (index: number) =>
  `oo${index.toString(36).padStart(4, "0")}Pz7hRvsQyXbHqmUbTDrLmn1cDXtZ9g2KwXo4NNeBEqVHcuZu`.slice(
    0,
    51
  );

const row = (index: number, timestamp: string, fields: Partial<ExportRecord>): ExportRecord => ({
  timestamp,
  level: 8_000_000 + index,
  hash: hashOf(index),
  operationId: index,
  sourceId: index,
  sourceOrder: 0,
  kind: "transaction",
  direction: "out",
  assetSymbol: "XTZ",
  assetContract: null,
  tokenId: null,
  amount: "0",
  amountUnit: "asset",
  feeXtz: "0",
  bakerFeeXtz: "0",
  storageFeeXtz: "0",
  counterparty: null,
  status: "applied",
  network: "mainnet",
  ...fields,
});

const token = (contract: string, symbol: string, tokenId = "0") => ({
  kind: "token_transfer",
  assetSymbol: symbol,
  assetContract: contract,
  tokenId,
});

const FEE = { feeXtz: "0.001842", bakerFeeXtz: "0.000842", storageFeeXtz: "0.001" };

/** A year of an active account, a row of each kind. */
const statementRecords = (): ExportRecord[] => [
  row(1, "2026-01-03T09:12:44Z", {
    direction: "in",
    amount: "1250.5",
    counterparty: ALICE,
  }),
  row(2, "2026-01-19T17:40:02Z", { ...FEE, amount: "12.345678", counterparty: ALICE }),
  row(3, "2026-02-02T08:05:31Z", {
    ...FEE,
    kind: "contract_call",
    direction: "fee_only",
    counterparty: DEX,
  }),
  row(3, "2026-02-02T08:05:31Z", {
    ...token(USDT, "USDt"),
    sourceId: 31,
    sourceOrder: 1,
    direction: "in",
    amount: "1000",
    counterparty: DEX,
  }),
  row(4, "2026-03-14T21:58:10Z", {
    ...token(BRIDGED, "Wrapped Ether bridged from Ethereum mainnet through the Plenty bridge"),
    ...FEE,
    direction: "out",
    amount: "0.000000000000000001",
    counterparty: DEX,
  }),
  row(5, "2026-03-29T00:30:00Z", {
    ...token(RTL_TOKEN, "دينار رقمي"),
    direction: "in",
    amount: "250",
    counterparty: ALICE,
  }),
  row(6, "2026-04-11T12:00:00Z", {
    ...token(NO_METADATA, NO_METADATA),
    direction: "in",
    amount: "5216",
    amountUnit: "base_units",
    counterparty: DEX,
  }),
  row(7, "2026-05-01T06:45:12Z", {
    ...token(DEX, `<img src=x onerror="alert(1)">`, "42"),
    direction: "in",
    amount: "1",
    counterparty: DEX,
  }),
  row(8, "2026-06-09T10:15:00Z", {
    ...FEE,
    kind: "delegation",
    direction: "fee_only",
    counterparty: BAKER,
  }),
  row(9, "2026-06-09T10:16:00Z", {
    ...FEE,
    kind: "stake",
    direction: "self",
    amount: "1000",
    counterparty: BAKER,
  }),
  row(10, "2026-08-20T15:20:44Z", {
    ...FEE,
    kind: "unstake",
    direction: "self",
    amount: "200",
    counterparty: BAKER,
  }),
  row(11, "2026-09-02T15:21:02Z", {
    ...FEE,
    kind: "finalize_unstake",
    direction: "self",
    amount: "200",
  }),
  row(12, "2026-10-05T19:03:27Z", {
    ...FEE,
    status: "failed",
    counterparty: ALICE,
  }),
  row(13, "2026-10-26T01:30:00Z", { ...FEE, kind: "reveal", direction: "fee_only" }),
  row(14, "2026-11-12T13:37:00Z", {
    ...FEE,
    kind: "origination",
    amount: "5",
    counterparty: NEW_CONTRACT,
  }),
  row(15, "2026-12-01T08:00:00Z", {
    ...FEE,
    kind: "delegation",
    direction: "fee_only",
    counterparty: null,
  }),
];

// A row every other day through the year: enough rows to run over several pages.
const longRecords = (): ExportRecord[] =>
  Array.from({ length: 180 }, (_, index) => {
    const day = new Date(Date.UTC(2026, 0, 1 + index * 2, 8 + (index % 12), index % 60));
    const timestamp = `${day.toISOString().slice(0, 19)}Z`;
    return index % 3 === 0
      ? row(100 + index, timestamp, {
          ...token(USDT, "USDt"),
          direction: "in",
          amount: String(10 + index),
          counterparty: DEX,
        })
      : row(100 + index, timestamp, {
          ...FEE,
          direction: index % 3 === 1 ? "out" : "in",
          amount: `${index}.${String(index * 7919).padStart(6, "0")}`,
          counterparty: ALICE,
        });
  });

const RECORDS = {
  statement: statementRecords,
  long: longRecords,
  empty: (): ExportRecord[] => [],
} as const;

/** The report of the fixture wallet's first account over this year, in Berlin's time zone. */
export const fixtureReport = (
  kind: keyof typeof RECORDS,
  account: { address: string; label: string }
) =>
  buildActivityReport({
    records: RECORDS[kind](),
    accounts: [account],
    // The display name, as the export dialog passes it.
    networkName: "Mainnet",
    fromDate: "2026-01-01",
    toDate: "2026-12-11",
    // A zone with summer time, so that the offsets change within the year.
    timeZone: "Europe/Berlin",
    producedAt: "2026-12-11T10:00:00Z",
  });

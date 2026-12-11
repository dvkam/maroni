import { verifiedTokens } from "@maroni/tezos";
import { BigNumber } from "bignumber.js";

import { TEZ_SYMBOL, isNativeCurrencyName, tokenIdentifier } from "./assets";
import { NOT_INCLUDED } from "./notIncluded";
import {
  type ExportArtifact,
  type ExportCaveat,
  type ExportFormat,
  type ExportMeta,
  type ExportRecord,
} from "./types";

const VERIFIED_TOKEN_CONTRACTS: ReadonlySet<string> = new Set(verifiedTokens);
// What a ticker looks like; anything else (a long name, spaces, markup) is not used as one.
const TICKER = /^[A-Za-z0-9][\w.$-]{0,19}$/;
const BASE_UNITS_NOTE = "amount in the token's base units: its decimals are unknown";

// A spreadsheet runs a cell as a formula when it starts with one of these, also after
// leading whitespace. A plain negative number is the one exception that must stay as it is.
const FORMULA_START = /^(?:[=+\-@\t\r]|\s+[=+\-@])/;
const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?$/;

/** One CSV cell: formulas are defused, then the cell is quoted where RFC 4180 requires it. */
export const csvCell = (value: string | number | null): string => {
  const text = value === null ? "" : String(value);
  const safe = FORMULA_START.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

const csv = (header: readonly string[], rows: readonly (readonly (string | number | null)[])[]) =>
  [header, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";

const HTML_ENTITIES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapes text for use in HTML content and in quoted attribute values. */
export const escapeHtml = (text: string): string =>
  text.replaceAll(/[&<>"']/g, character => HTML_ENTITIES[character] ?? character);

// Zero moves nothing. An amount that is not a number is kept so that it shows up, not dropped.
const movesSomething = (amount: string) => !new BigNumber(amount).isZero();

const pad = (value: number) => String(value).padStart(2, "0");

const utcParts = (timestamp: string) => {
  const date = new Date(timestamp);
  return {
    date: `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`,
    usDate: `${pad(date.getUTCMonth() + 1)}/${pad(date.getUTCDate())}/${date.getUTCFullYear()}`,
    time: `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`,
  };
};

const STANDARD_COLUMNS = [
  "timestamp",
  "level",
  "hash",
  "operationId",
  "sourceId",
  "sourceOrder",
  "kind",
  "direction",
  "assetSymbol",
  "assetContract",
  "tokenId",
  "amount",
  "amountUnit",
  "feeXtz",
  "bakerFeeXtz",
  "storageFeeXtz",
  "counterparty",
  "status",
  "network",
] as const satisfies readonly (keyof ExportRecord)[];

// Excel reads a CSV without a byte order mark in the system's legacy code page, which garbles
// token symbols outside ASCII when the file is opened with a double click. The tax layouts leave
// it out: they hold only ASCII, so the mark gains nothing there and is one more thing for an
// importer to trip over.
// Built from its code point: the formatter would turn an escape into an invisible character.
const UTF8_BOM = String.fromCodePoint(0xfeff);

const standardCsv = (records: readonly ExportRecord[]) =>
  UTF8_BOM +
  csv(
    STANDARD_COLUMNS,
    records.map(record => STANDARD_COLUMNS.map(column => record[column]))
  );

type Movement = { amount: string; currency: string };

// What a tax tool needs to know about one line of history: what left, what arrived, the fee.
type TaxRow = {
  record: ExportRecord;
  sent: Movement | null;
  received: Movement | null;
  fee: string | null;
  /** The row exists only because a fee was paid. */
  feeOnly: boolean;
  /** One of the amounts is in a token's base units. */
  baseUnits: boolean;
};

/**
 * The currency a tax tool sees, which it uses to value the amount:
 * - tez: `XTZ`;
 * - a token of a contract the wallet lists as verified, with a ticker-like symbol that is not
 *   tez's own name: that symbol, e.g. `USDt`;
 * - any other token: `<contract>:<tokenId>`, so that a token calling itself XTZ or USDC is not
 *   valued as that asset;
 * - a token amount in base units: `UNSCALED:<contract>:<tokenId>`, so that it is not read as
 *   whole tokens of any asset.
 */
const taxCurrency = (record: ExportRecord): string => {
  if (record.assetContract === null) {
    return TEZ_SYMBOL;
  }
  const identifier = tokenIdentifier(record.assetContract, record.tokenId);
  if (record.amountUnit === "base_units") {
    return `UNSCALED:${identifier}`;
  }
  const symbol = record.assetSymbol;
  return VERIFIED_TOKEN_CONTRACTS.has(record.assetContract) &&
    TICKER.test(symbol) &&
    !isNativeCurrencyName(symbol)
    ? symbol
    : identifier;
};

const movementOf = (record: ExportRecord): Movement => ({
  amount: record.amount,
  currency: taxCurrency(record),
});

const isTokenRow = (record: ExportRecord) => record.assetContract !== null;

// The contract the wallet called in the operation it signed, when that is what it did.
const calledContractOf = (group: readonly ExportRecord[]): string | null => {
  const signed = group.find(
    record =>
      record.sourceOrder === 0 &&
      record.sourceId === record.operationId &&
      (record.kind === "transaction" || record.kind === "contract_call") &&
      (record.direction === "out" || record.direction === "fee_only")
  );
  const target = signed?.counterparty;
  return target?.startsWith("KT1") === true ? target : null;
};

// The rows of one signed operation, or a single row that belongs to none. Movements between the
// wallet's own accounts, calls, delegations and staking change nothing a tax tool tracks, apart
// from the fee.
const operationTaxRows = (group: readonly ExportRecord[]): TaxRow[] => {
  const [first] = group;
  if (first === undefined) {
    return [];
  }
  const totalFee = group.reduce((total, record) => total.plus(record.feeXtz), new BigNumber(0));
  const fee = totalFee.gt(0) ? totalFee.toFixed() : null;
  const moved = group.filter(
    record =>
      (record.direction === "in" || record.direction === "out") && movesSomething(record.amount)
  );
  const sent = moved.filter(record => record.direction === "out");
  const received = moved.filter(record => record.direction === "in");

  // One asset out to the contract the wallet called and one back from it, in the same
  // operation, is a trade: one row, as tax tools expect. Anything else stays apart.
  const calledContract = calledContractOf(group);
  const [onlySent] = sent;
  const [onlyReceived] = received;
  if (
    sent.length === 1 &&
    received.length === 1 &&
    onlySent &&
    onlyReceived &&
    calledContract !== null &&
    onlySent.counterparty === calledContract &&
    onlyReceived.counterparty === calledContract &&
    (isTokenRow(onlySent) || isTokenRow(onlyReceived))
  ) {
    return [
      {
        record: onlySent,
        sent: movementOf(onlySent),
        received: movementOf(onlyReceived),
        fee,
        feeOnly: false,
        baseUnits: [onlySent, onlyReceived].some(record => record.amountUnit === "base_units"),
      },
    ];
  }

  const rows = moved.map((record): TaxRow => ({
    record,
    sent: record.direction === "out" ? movementOf(record) : null,
    received: record.direction === "in" ? movementOf(record) : null,
    fee: null,
    feeOnly: false,
    baseUnits: record.amountUnit === "base_units",
  }));
  if (fee === null) {
    return rows;
  }
  // The fee goes on the first outgoing row, or on a row of its own when nothing went out.
  const payer = rows.findIndex(row => row.sent !== null);
  if (payer === -1) {
    const paid = { amount: fee, currency: TEZ_SYMBOL };
    const feeRow: TaxRow = {
      record: first,
      sent: paid,
      received: null,
      fee: null,
      feeOnly: true,
      baseUnits: false,
    };
    return [feeRow, ...rows];
  }
  return rows.map((row, index) => (index === payer ? { ...row, fee } : row));
};

// Rows are grouped by the operation their signer submitted, never by hash alone: one hash can
// carry a batch of unrelated operations. A row that belongs to no signed operation in the export
// stands alone.
const taxRows = (records: readonly ExportRecord[]): TaxRow[] => {
  const groups = new Map<string, ExportRecord[]>();
  records.forEach((record, index) => {
    const key = record.operationId === null ? `row ${index}` : `operation ${record.operationId}`;
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [record]);
    } else {
      group.push(record);
    }
  });
  return [...groups.values()].flatMap(operationTaxRows);
};

const describe = ({ record, baseUnits }: TaxRow) =>
  [record.kind, record.counterparty, baseUnits ? `(${BASE_UNITS_NOTE})` : null]
    .filter(part => part !== null && part !== "")
    .join(" ");

// Koinly's universal template. Koinly matches column names exactly and reads a date as
// `YYYY-MM-DD HH:mm:ss` in UTC, with no zone written.
const KOINLY_HEADER = [
  "Date",
  "Sent Amount",
  "Sent Currency",
  "Received Amount",
  "Received Currency",
  "Fee Amount",
  "Fee Currency",
  "Net Worth Amount",
  "Net Worth Currency",
  "Tag",
  "Description",
  "TxHash",
] as const;

// Koinly asks for a decimal point in every amount, also in a whole number.
const koinlyAmount = (amount: string) => (/^\d+$/.test(amount) ? `${amount}.0` : amount);

const koinlyCsv = (records: readonly ExportRecord[]) =>
  csv(
    KOINLY_HEADER,
    taxRows(records).map(row => {
      const { record, sent, received, fee, feeOnly } = row;
      const { date, time } = utcParts(record.timestamp);
      return [
        `${date} ${time}`,
        sent === null ? "" : koinlyAmount(sent.amount),
        sent?.currency ?? "",
        received === null ? "" : koinlyAmount(received.amount),
        received?.currency ?? "",
        fee === null ? "" : koinlyAmount(fee),
        fee === null ? "" : TEZ_SYMBOL,
        "",
        "",
        // Koinly's tag for a fee paid on its own.
        feeOnly ? "cost" : "",
        describe(row),
        record.hash,
      ];
    })
  );

const COINTRACKER_HEADER = [
  "Date",
  "Received Quantity",
  "Received Currency",
  "Sent Quantity",
  "Sent Currency",
  "Fee Amount",
  "Fee Currency",
  "Tag",
] as const;

const cointrackerCsv = (records: readonly ExportRecord[]) =>
  csv(
    COINTRACKER_HEADER,
    taxRows(records).map(({ record, sent, received, fee, feeOnly }) => {
      const { usDate, time } = utcParts(record.timestamp);
      return [
        `${usDate} ${time}`,
        received?.amount ?? "",
        received?.currency ?? "",
        sent?.amount ?? "",
        sent?.currency ?? "",
        fee ?? "",
        fee === null ? "" : TEZ_SYMBOL,
        // CoinTracker's tag for a network fee; an untagged row that only sends would count as
        // tez sent away.
        feeOnly ? "FEE/BLOCKCHAIN_FEE" : "",
      ];
    })
  );

const isTaxLayout = (format: ExportFormat) =>
  format === "csv_koinly" || format === "csv_cointracker";

const BASE_UNITS_REASON =
  "Some token amounts are in the token's smallest unit because its decimals are unknown. " +
  "They are not whole tokens.";
const TAX_CURRENCY_MARK = "Their currency is UNSCALED: followed by the token's contract and ID.";

// Each sentence says how the format marks such an amount, so that the reader can find them.
const BASE_UNITS_CAVEAT: Readonly<Record<ExportFormat, string>> = {
  csv_standard: `${BASE_UNITS_REASON} Their amountUnit column says base_units.`,
  csv_koinly: `${BASE_UNITS_REASON} ${TAX_CURRENCY_MARK}`,
  csv_cointracker: `${BASE_UNITS_REASON} ${TAX_CURRENCY_MARK}`,
  json: `${BASE_UNITS_REASON} Their amountUnit is base_units.`,
  pdf_print:
    "Amounts marked (base units) are in the token's smallest unit, because its decimals are " +
    "unknown. They are not whole tokens.",
};

const TAX_LAYOUT_CAVEAT =
  "This layout lists what moved in or out, with fees. Moves between the accounts in this " +
  "export, delegations and staking appear only as their fees. A swap is one line when you " +
  "sent one asset to the contract you called and got one back from it. Other swaps and " +
  "purchases have a line for each asset.";
const UTC_CAVEAT = "Times in the file are in UTC.";

// The most each tool documents it imports from one file: CoinTracker counts rows, Koinly bytes.
// A megabyte is taken as a million bytes, the smaller of its two readings.
export const COINTRACKER_MAX_ROWS = 40_000;
export const KOINLY_MAX_BYTES = 10_000_000;

/** The limits a file is checked against; only tests pass others than the documented ones. */
export type FileLimits = { readonly cointrackerRows: number; readonly koinlyBytes: number };

const FILE_LIMITS: FileLimits = {
  cointrackerRows: COINTRACKER_MAX_ROWS,
  koinlyBytes: KOINLY_MAX_BYTES,
};

const formatCount = (count: number) => count.toLocaleString("en-US");

/** The caveat for a CoinTracker file of this many rows, or null when CoinTracker takes it. */
export const cointrackerLimitCaveat = (
  rows: number,
  maxRows: number = COINTRACKER_MAX_ROWS
): ExportCaveat | null =>
  rows > maxRows
    ? {
        kind: "file_limit",
        text:
          `CoinTracker accepts at most ${formatCount(maxRows)} rows per file; ` +
          `this file has ${formatCount(rows)}. Split it by time frame.`,
      }
    : null;

/** The caveat for a Koinly file of this many bytes, or null when Koinly takes it. */
export const koinlyLimitCaveat = (
  bytes: number,
  maxBytes: number = KOINLY_MAX_BYTES
): ExportCaveat | null => {
  if (bytes <= maxBytes) {
    return null;
  }
  // Rounded up, so that a file just over the limit does not read as 10.0 MB.
  const megabytes = (Math.ceil(bytes / 100_000) / 10).toFixed(1);
  return {
    kind: "file_limit",
    text:
      `Koinly accepts files of at most ${maxBytes / 1_000_000} MB; ` +
      `this file is ${megabytes} MB. Split it by time frame.`,
  };
};

// Measures the file the way its tax tool counts it: CoinTracker by rows, Koinly by bytes.
const fileLimitCaveat = (
  records: readonly ExportRecord[],
  format: ExportFormat,
  content: string,
  limits: FileLimits
): ExportCaveat | null => {
  switch (format) {
    case "csv_cointracker":
      return cointrackerLimitCaveat(taxRows(records).length, limits.cointrackerRows);
    case "csv_koinly":
      return koinlyLimitCaveat(new TextEncoder().encode(content).length, limits.koinlyBytes);
    default:
      return null;
  }
};

// Whether the file shows an amount in base units. A tax layout leaves out rows that move nothing
// it tracks, so only the rows it writes count.
const showsBaseUnits = (records: readonly ExportRecord[], format: ExportFormat) =>
  isTaxLayout(format)
    ? taxRows(records).some(row => row.baseUnits)
    : records.some(record => record.amountUnit === "base_units");

/** What a reader of this file must know, given what it holds and how it is laid out. */
const caveatsOf = (
  records: readonly ExportRecord[],
  format: ExportFormat,
  content: string,
  limits: FileLimits
): ExportCaveat[] => [
  // First, since the tool refuses the file until it is split.
  ...[fileLimitCaveat(records, format, content, limits)].filter(caveat => caveat !== null),
  ...(showsBaseUnits(records, format)
    ? [{ kind: "base_units", text: BASE_UNITS_CAVEAT[format] } as const]
    : []),
  ...(isTaxLayout(format) ? [{ kind: "tax_layout", text: TAX_LAYOUT_CAVEAT } as const] : []),
  { kind: "utc", text: UTC_CAVEAT },
];

const json = (records: readonly ExportRecord[], meta: ExportMeta) =>
  `${JSON.stringify(
    {
      schemaVersion: 1,
      network: meta.networkName,
      generatedAt: meta.generatedAt,
      addresses: meta.addresses,
      notIncluded: NOT_INCLUDED,
      records,
    },
    null,
    2
  )}\n`;

const PRINT_COLUMNS = [
  ["Time (UTC)", (record: ExportRecord) => record.timestamp],
  ["Kind", (record: ExportRecord) => record.kind],
  ["Direction", (record: ExportRecord) => record.direction],
  [
    "Amount",
    (record: ExportRecord) =>
      record.amountUnit === "base_units" ? `${record.amount} (base units)` : record.amount,
  ],
  ["Asset", (record: ExportRecord) => record.assetSymbol],
  ["Fee (XTZ)", (record: ExportRecord) => record.feeXtz],
  ["Counterparty", (record: ExportRecord) => record.counterparty ?? ""],
  ["Status", (record: ExportRecord) => record.status],
  ["Operation", (record: ExportRecord) => record.hash],
] as const;

const NUMERIC_PRINT_COLUMNS = new Set(["Amount", "Fee (XTZ)"]);

/**
 * The ledger as markup for printing: a heading, a line of context, what the export leaves out
 * and one table. It has no scripts and no external assets, and every value is escaped.
 */
export const printableLedger = (records: readonly ExportRecord[], meta: ExportMeta): string => {
  const baseUnits = showsBaseUnits(records, "pdf_print");
  const head = PRINT_COLUMNS.map(([label]) => `<th>${escapeHtml(label)}</th>`).join("");
  const body = records
    .map(
      record =>
        `<tr>${PRINT_COLUMNS.map(([label, read]) => {
          const numeric = NUMERIC_PRINT_COLUMNS.has(label) ? ' class="num"' : "";
          return `<td${numeric}>${escapeHtml(read(record))}</td>`;
        }).join("")}</tr>`
    )
    .join("\n");
  return [
    `<h1>Maroni activity</h1>`,
    `<p>Network: ${escapeHtml(meta.networkName)}. Generated: ${escapeHtml(meta.generatedAt)}. ` +
      `Accounts: ${meta.addresses.map(escapeHtml).join(", ")}. Rows: ${records.length}.</p>`,
    `<h2>Not included</h2>`,
    `<ul>${NOT_INCLUDED.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`,
    ...(baseUnits ? [`<p>${escapeHtml(BASE_UNITS_CAVEAT.pdf_print)}</p>`] : []),
    `<table><thead><tr>${head}</tr></thead><tbody>`,
    body,
    `</tbody></table>`,
  ].join("\n");
};

const PRINT_STYLE =
  "body{font:12px/1.4 system-ui,sans-serif;margin:24px;color:#111}" +
  "h1{font-size:18px;margin:0 0 4px}" +
  "h2{font-size:14px;margin:12px 0 4px}" +
  "table{border-collapse:collapse;width:100%}" +
  "th,td{border-bottom:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top;word-break:break-all}" +
  ".num{text-align:right;font-variant-numeric:tabular-nums;word-break:normal;white-space:nowrap}";

const html = (records: readonly ExportRecord[], meta: ExportMeta) =>
  `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8">` +
  `<title>Maroni activity</title><style>${PRINT_STYLE}</style></head>` +
  `<body>\n${printableLedger(records, meta)}\n</body></html>\n`;

const FORMATS: Readonly<
  Record<
    ExportFormat,
    {
      extension: string;
      mimeType: string;
      suffix: string;
      render: (records: readonly ExportRecord[], meta: ExportMeta) => string;
    }
  >
> = {
  csv_standard: { extension: "csv", mimeType: "text/csv", suffix: "", render: standardCsv },
  csv_koinly: { extension: "csv", mimeType: "text/csv", suffix: "-koinly", render: koinlyCsv },
  csv_cointracker: {
    extension: "csv",
    mimeType: "text/csv",
    suffix: "-cointracker",
    render: cointrackerCsv,
  },
  json: { extension: "json", mimeType: "application/json", suffix: "", render: json },
  pdf_print: { extension: "html", mimeType: "text/html", suffix: "", render: html },
};

const fileSafe = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");

/**
 * `serializeExportRecords` with the file limits as a parameter, so that a test can reach them
 * with a small file. Not exported from the package.
 */
export const serializeWithLimits = (
  records: readonly ExportRecord[],
  format: ExportFormat,
  meta: ExportMeta,
  limits: FileLimits
): ExportArtifact => {
  const { extension, mimeType, suffix, render } = FORMATS[format];
  const day = meta.generatedAt.slice(0, 10);
  const content = render(records, meta);
  return {
    filename: `maroni-activity-${fileSafe(meta.networkName)}-${fileSafe(day)}${suffix}.${extension}`,
    mimeType,
    content,
    recordCount: records.length,
    notIncluded: NOT_INCLUDED,
    caveats: caveatsOf(records, format, content, limits),
  };
};

/** Renders ledger rows in one of the export formats. */
export const serializeExportRecords = (
  records: readonly ExportRecord[],
  format: ExportFormat,
  meta: ExportMeta
): ExportArtifact => serializeWithLimits(records, format, meta, FILE_LIMITS);

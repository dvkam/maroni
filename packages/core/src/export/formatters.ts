import { BigNumber } from "bignumber.js";

import {
  type ExportArtifact,
  type ExportFormat,
  type ExportMeta,
  type ExportRecord,
} from "./types";

const TEZ_SYMBOL = "XTZ";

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

const isPositive = (amount: string) => new BigNumber(amount).gt(0);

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
  "sourceId",
  "sourceOrder",
  "kind",
  "direction",
  "assetSymbol",
  "assetContract",
  "tokenId",
  "amount",
  "feeXtz",
  "bakerFeeXtz",
  "storageFeeXtz",
  "counterparty",
  "status",
  "network",
] as const satisfies readonly (keyof ExportRecord)[];

const standardCsv = (records: readonly ExportRecord[]) =>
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
};

const movementOf = (record: ExportRecord): Movement => ({
  amount: record.amount,
  currency: record.assetSymbol,
});

// The rows of one operation group (same hash). Movements between the wallet's own accounts,
// calls, delegations and staking change nothing a tax tool tracks, apart from the fee.
const operationTaxRows = (group: readonly ExportRecord[]): TaxRow[] => {
  const [first] = group;
  if (first === undefined) {
    return [];
  }
  const totalFee = group.reduce((total, record) => total.plus(record.feeXtz), new BigNumber(0));
  const fee = totalFee.gt(0) ? totalFee.toFixed() : null;
  const moved = group.filter(
    record => (record.direction === "in" || record.direction === "out") && isPositive(record.amount)
  );
  const sent = moved.filter(record => record.direction === "out");
  const received = moved.filter(record => record.direction === "in");

  // One asset out and one in under the same operation is a trade: one row, as tax tools expect.
  const [onlySent] = sent;
  const [onlyReceived] = received;
  if (sent.length === 1 && received.length === 1 && onlySent && onlyReceived) {
    return [
      {
        record: onlySent,
        sent: movementOf(onlySent),
        received: movementOf(onlyReceived),
        fee,
        feeOnly: false,
      },
    ];
  }

  const rows = moved.map((record): TaxRow => ({
    record,
    sent: record.direction === "out" ? movementOf(record) : null,
    received: record.direction === "in" ? movementOf(record) : null,
    fee: null,
    feeOnly: false,
  }));
  if (fee === null) {
    return rows;
  }
  // The fee goes on the first outgoing row, or on a row of its own when nothing went out.
  const payer = rows.findIndex(row => row.sent !== null);
  if (payer === -1) {
    const paid = { amount: fee, currency: TEZ_SYMBOL };
    return [{ record: first, sent: paid, received: null, fee: null, feeOnly: true }, ...rows];
  }
  return rows.map((row, index) => (index === payer ? { ...row, fee } : row));
};

const taxRows = (records: readonly ExportRecord[]): TaxRow[] => {
  const rows: TaxRow[] = [];
  let start = 0;
  while (start < records.length) {
    const hash = records[start]?.hash ?? "";
    let end = start + 1;
    // Token transfers that belong to no fetched operation have no hash and stand alone.
    if (hash !== "") {
      while (records[end]?.hash === hash) {
        end += 1;
      }
    }
    rows.push(...operationTaxRows(records.slice(start, end)));
    start = end;
  }
  return rows;
};

const describe = (record: ExportRecord) =>
  [record.kind, record.counterparty].filter(part => part !== null && part !== "").join(" ");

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
  "Label",
  "Description",
  "TxHash",
] as const;

const koinlyCsv = (records: readonly ExportRecord[]) =>
  csv(
    KOINLY_HEADER,
    taxRows(records).map(({ record, sent, received, fee, feeOnly }) => {
      const { date, time } = utcParts(record.timestamp);
      return [
        `${date} ${time} UTC`,
        sent?.amount ?? "",
        sent?.currency ?? "",
        received?.amount ?? "",
        received?.currency ?? "",
        fee ?? "",
        fee === null ? "" : TEZ_SYMBOL,
        "",
        "",
        feeOnly ? "cost" : "",
        describe(record),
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
    taxRows(records).map(({ record, sent, received, fee }) => {
      const { usDate, time } = utcParts(record.timestamp);
      return [
        `${usDate} ${time}`,
        received?.amount ?? "",
        received?.currency ?? "",
        sent?.amount ?? "",
        sent?.currency ?? "",
        fee ?? "",
        fee === null ? "" : TEZ_SYMBOL,
        "",
      ];
    })
  );

const json = (records: readonly ExportRecord[], meta: ExportMeta) =>
  `${JSON.stringify(
    {
      schemaVersion: 1,
      network: meta.networkName,
      generatedAt: meta.generatedAt,
      addresses: meta.addresses,
      records,
    },
    null,
    2
  )}\n`;

const PRINT_COLUMNS = [
  ["Time (UTC)", (record: ExportRecord) => record.timestamp],
  ["Kind", (record: ExportRecord) => record.kind],
  ["Direction", (record: ExportRecord) => record.direction],
  ["Amount", (record: ExportRecord) => record.amount],
  ["Asset", (record: ExportRecord) => record.assetSymbol],
  ["Fee (XTZ)", (record: ExportRecord) => record.feeXtz],
  ["Counterparty", (record: ExportRecord) => record.counterparty ?? ""],
  ["Status", (record: ExportRecord) => record.status],
  ["Operation", (record: ExportRecord) => record.hash],
] as const;

const NUMERIC_PRINT_COLUMNS = new Set(["Amount", "Fee (XTZ)"]);

/**
 * The ledger as markup for printing: a heading, a line of context and one table. It has no
 * scripts and no external assets, and every value is escaped.
 */
export const printableLedger = (records: readonly ExportRecord[], meta: ExportMeta): string => {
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
    `<table><thead><tr>${head}</tr></thead><tbody>`,
    body,
    `</tbody></table>`,
  ].join("\n");
};

const PRINT_STYLE =
  "body{font:12px/1.4 system-ui,sans-serif;margin:24px;color:#111}" +
  "h1{font-size:18px;margin:0 0 4px}" +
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

/** Renders ledger rows in one of the export formats. */
export const serializeExportRecords = (
  records: readonly ExportRecord[],
  format: ExportFormat,
  meta: ExportMeta
): ExportArtifact => {
  const { extension, mimeType, suffix, render } = FORMATS[format];
  const day = meta.generatedAt.slice(0, 10);
  return {
    filename: `maroni-activity-${fileSafe(meta.networkName)}-${fileSafe(day)}${suffix}.${extension}`,
    mimeType,
    content: render(records, meta),
    recordCount: records.length,
  };
};

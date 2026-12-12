import { formatPkh } from "@maroni/tezos";
import { BigNumber } from "bignumber.js";

import { TEZ_SYMBOL } from "./assets";
import { NOT_INCLUDED } from "./notIncluded";
import { type ExportCaveat, type ExportRecord } from "./types";

/**
 * The most rows a printable report holds. Chromium prints a report of this many rows in about
 * five seconds, as some 280 A4 pages, and the time grows with the rows; past this, print
 * previews stall, and a statement that long is easier to work with as a CSV file.
 */
export const PRINTABLE_REPORT_MAX_ROWS = 5_000;

export type ActivityReportAccount = {
  readonly address: string;
  /** The name the wallet gives the account, if any. */
  readonly label: string | null;
};

/** One line of the report's table. Every value is plain text, ready to show. */
export type ActivityReportRow = {
  readonly date: string;
  /** The time of day with its offset from UTC, for example `14:05 UTC+2`. */
  readonly time: string;
  /** What happened, in plain words. */
  readonly description: string;
  /** The operation's hash; null for a token transfer that belongs to no exported operation. */
  readonly operation: string | null;
  readonly counterparty: string | null;
  /** Signed for money in (+) and out (−); null when nothing moved. */
  readonly amount: string | null;
  readonly asset: string | null;
  /** In tez; null when the accounts paid no fee for this line. */
  readonly fee: string | null;
};

/** What came in and went out of one asset over the period. */
export type ActivityReportTotal = {
  readonly asset: string;
  readonly received: string;
  readonly sent: string;
};

export type ActivityReportDetail = { readonly term: string; readonly description: string };

/** A statement of the activity of some accounts over a period, as a person reads it. */
export type ActivityReport = {
  readonly title: string;
  /** Who the report is about, as the title names them. */
  readonly subject: string;
  readonly networkName: string;
  readonly accounts: readonly ActivityReportAccount[];
  /** Period, time zone, network, rows and when the report was produced. */
  readonly details: readonly ActivityReportDetail[];
  /** How to read the report, in the order to show it. */
  readonly caveats: readonly ExportCaveat[];
  readonly rows: readonly ActivityReportRow[];
  /** Said instead of the table when the period has no activity; null otherwise. */
  readonly noActivity: string | null;
  readonly totals: readonly ActivityReportTotal[];
  /** Everything the accounts paid in fees, in tez; null when they paid none. */
  readonly feesPaid: string | null;
  readonly totalsNote: string;
  /** Activity that no export contains, one sentence per kind. */
  readonly notIncluded: readonly string[];
};

export type ActivityReportInput = {
  readonly records: readonly ExportRecord[];
  readonly accounts: readonly { readonly address: string; readonly label?: string | undefined }[];
  /** The network as a person reads its name (networkDisplayName), for the title and details. */
  readonly networkName: string;
  /** The first day of the period in `timeZone`, `YYYY-MM-DD`; undefined for all time. */
  readonly fromDate: string | undefined;
  /** The last day of the period in `timeZone`, `YYYY-MM-DD`. */
  readonly toDate: string;
  /** IANA name of the time zone every date and time is shown in, such as `Europe/Berlin`. */
  readonly timeZone: string;
  /** When the report was produced, ISO 8601. */
  readonly producedAt: string;
};

const MINUS = "−";

const BASE_UNITS_CAVEAT =
  "Amounts marked (base units) are in the token's smallest unit, because its decimals are " +
  "unknown. They are not whole tokens.";

const TOTALS_NOTE =
  "Totals count what came in from and went out to other accounts. Tez and tokens moved " +
  "between the accounts of this report, staked or unstaked, and operations that failed are " +
  "not counted.";

// Grouped in thousands, every decimal kept: an amount on a statement is never rounded.
const AMOUNT_FORMAT: BigNumber.Format = {
  decimalSeparator: ".",
  groupSeparator: ",",
  groupSize: 3,
};

const pad = (value: number) => String(value).padStart(2, "0");

// Orders by UTF-16 code units, which is the same on every machine whatever its locale.
const compareText = (a: string, b: string): number => {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
};

/** An amount as a person reads it; one that is not a number is kept as written, so it shows. */
const formatAmount = (amount: string): string => {
  const value = new BigNumber(amount);
  return value.isFinite() ? value.toFormat(AMOUNT_FORMAT) : amount;
};

const isZero = (amount: string) => new BigNumber(amount).isZero();

// A time zone the runtime does not know falls back to UTC, which is then what the report says.
const usableTimeZone = (timeZone: string): string => {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone }).resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
};

const formatOffset = (minutes: number): string => {
  if (minutes === 0) {
    return "UTC";
  }
  const sign = minutes > 0 ? "+" : MINUS;
  const hours = Math.floor(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  return `UTC${sign}${hours}${rest === 0 ? "" : `:${pad(rest)}`}`;
};

/** Dates and times in one time zone, each time with its offset from UTC on that day. */
const clockIn = (timeZone: string) => {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  return (timestamp: string) => {
    const instant = new Date(timestamp);
    if (Number.isNaN(instant.getTime())) {
      return { date: timestamp, time: "" };
    }
    const parts = new Map(format.formatToParts(instant).map(part => [part.type, part.value]));
    const field = (type: Intl.DateTimeFormatPartTypes) => Number(parts.get(type));
    const [year, month, day] = [field("year"), field("month"), field("day")];
    const [hour, minute, second] = [field("hour"), field("minute"), field("second")];
    const wallClock = Date.UTC(year, month - 1, day, hour, minute, second);
    const offset = Math.round((wallClock - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
    return {
      date: `${year}-${pad(month)}-${pad(day)}`,
      time: `${pad(hour)}:${pad(minute)} ${formatOffset(offset)}`,
    };
  };
};

const accountName = ({ address, label }: ActivityReportAccount) => label ?? formatPkh(address);

const subjectOf = (accounts: readonly ActivityReportAccount[]): string => {
  const [first, second] = accounts;
  if (first === undefined) {
    return "no accounts";
  }
  if (accounts.length === 1) {
    return accountName(first);
  }
  if (accounts.length === 2 && second !== undefined) {
    return `${accountName(first)} and ${accountName(second)}`;
  }
  return `${accounts.length} accounts`;
};

const readableKind = (kind: string) => {
  const words = kind.replaceAll("_", " ").trim();
  return words === "" ? "Other" : `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};

const MOVED: Readonly<Record<ExportRecord["direction"], string>> = {
  in: "Received",
  out: "Sent",
  self: "Moved between these accounts",
  fee_only: "Paid a fee",
};

const moved = (direction: ExportRecord["direction"], singleAccount: boolean): string =>
  direction === "self" && singleAccount ? "Sent to the same account" : MOVED[direction];

// What a line of history means for the accounts, in the words of a bank statement.
const happened = (record: ExportRecord, singleAccount: boolean): string => {
  switch (record.kind) {
    case "transaction":
    case "token_transfer":
      return moved(record.direction, singleAccount);
    case "contract_call":
      return "Called a contract";
    case "delegation":
      return record.counterparty === null ? "Stopped delegating" : "Delegated";
    case "origination":
      return "Created a contract";
    case "reveal":
      return "Revealed the account's public key";
    case "stake":
      return "Staked";
    case "unstake":
      return "Unstaked";
    case "finalize_unstake":
      return "Finalized an unstake";
  }
  return readableKind(record.kind);
};

const describe = (record: ExportRecord, singleAccount: boolean) => {
  const words = happened(record, singleAccount);
  return record.status === "applied" ? words : `${words} (failed)`;
};

const assetName = (record: ExportRecord) =>
  record.amountUnit === "base_units" ? `${record.assetSymbol} (base units)` : record.assetSymbol;

const signedAmount = (record: ExportRecord): string | null => {
  if (isZero(record.amount)) {
    return null;
  }
  const amount = formatAmount(record.amount);
  switch (record.direction) {
    case "in":
      return `+${amount}`;
    case "out":
      return `${MINUS}${amount}`;
    default:
      return amount;
  }
};

const rowOf =
  (clock: ReturnType<typeof clockIn>, singleAccount: boolean) =>
  (record: ExportRecord): ActivityReportRow => {
    const amount = signedAmount(record);
    return {
      ...clock(record.timestamp),
      description: describe(record, singleAccount),
      operation: record.hash === "" ? null : record.hash,
      counterparty: record.counterparty,
      amount,
      asset: amount === null ? null : assetName(record),
      fee: isZero(record.feeXtz) ? null : formatAmount(record.feeXtz),
    };
  };

type Tally = {
  name: string;
  contract: string | null;
  tokenId: string | null;
  baseUnits: boolean;
  received: BigNumber;
  sent: BigNumber;
  /** One of its amounts is not a number, so no sum of it can be trusted. */
  unusable: boolean;
};

// The same asset in the same unit; a token's symbol alone may be shared by any number of tokens.
const assetKey = (record: ExportRecord) =>
  record.assetContract === null
    ? TEZ_SYMBOL
    : `${record.assetContract}:${record.tokenId ?? ""}:${record.amountUnit}`;

const totalsOf = (records: readonly ExportRecord[]): ActivityReportTotal[] => {
  const tallies = new Map<string, Tally>();
  for (const record of records) {
    if (record.status !== "applied" || (record.direction !== "in" && record.direction !== "out")) {
      continue;
    }
    const key = assetKey(record);
    const tally = tallies.get(key) ?? {
      name: record.assetContract === null ? TEZ_SYMBOL : record.assetSymbol,
      contract: record.assetContract,
      tokenId: record.tokenId,
      baseUnits: record.amountUnit === "base_units",
      received: new BigNumber(0),
      sent: new BigNumber(0),
      unusable: false,
    };
    const amount = new BigNumber(record.amount);
    if (!amount.isFinite()) {
      tally.unusable = true;
    } else if (record.direction === "in") {
      tally.received = tally.received.plus(amount);
    } else {
      tally.sent = tally.sent.plus(amount);
    }
    tallies.set(key, tally);
  }

  const usable = [...tallies.values()].filter(tally => !tally.unusable);
  const nameCount = new Map<string, number>();
  for (const { name } of usable) {
    nameCount.set(name, (nameCount.get(name) ?? 0) + 1);
  }
  const labelOf = (tally: Tally) => {
    // Tokens that share a symbol are told apart by their contract and token id.
    const shared = (nameCount.get(tally.name) ?? 0) > 1 && tally.contract !== null;
    const identity = shared ? ` (${formatPkh(tally.contract ?? "")} #${tally.tokenId ?? ""})` : "";
    return `${tally.name}${identity}${tally.baseUnits ? " (base units)" : ""}`;
  };
  return usable
    .map(tally => ({
      asset: labelOf(tally),
      received: formatAmount(tally.received.toFixed()),
      sent: formatAmount(tally.sent.toFixed()),
      isTez: tally.contract === null,
    }))
    .toSorted((a, b) => Number(b.isTez) - Number(a.isTez) || compareText(a.asset, b.asset))
    .map(({ asset, received, sent }) => ({ asset, received, sent }));
};

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/**
 * The report of `records`, the same rows the other export formats write: who and what it covers,
 * a line per row in the given time zone, totals per asset, and what it does not include.
 */
export const buildActivityReport = (input: ActivityReportInput): ActivityReport => {
  const { records, networkName, fromDate, toDate, producedAt } = input;
  const timeZone = usableTimeZone(input.timeZone);
  const clock = clockIn(timeZone);
  const accounts = input.accounts.map(({ address, label }) => ({
    address,
    label: label === undefined || label.trim() === "" ? null : label,
  }));
  const singleAccount = accounts.length === 1;
  const subject = subjectOf(accounts);
  const produced = clock(producedAt);
  const feesPaid = records.reduce(
    (total, record) =>
      new BigNumber(record.feeXtz).isFinite() ? total.plus(record.feeXtz) : total,
    new BigNumber(0)
  );

  return {
    title: `Activity of ${subject} on ${networkName}`,
    subject,
    networkName,
    accounts,
    details: [
      {
        term: "Period",
        description:
          fromDate === undefined ? `Everything up to ${toDate}` : `${fromDate} to ${toDate}`,
      },
      { term: "Time zone", description: timeZone },
      { term: "Network", description: networkName },
      { term: "Rows", description: plural(records.length, "row", "rows") },
      { term: "Produced", description: `${produced.date} ${produced.time} with Maroni` },
    ],
    caveats: [
      ...(records.some(record => record.amountUnit === "base_units")
        ? [{ kind: "base_units", text: BASE_UNITS_CAVEAT } as const]
        : []),
      {
        kind: "time_zone",
        text:
          timeZone === "UTC"
            ? "Times are in UTC."
            : `Times are in the ${timeZone} time zone, each with its offset from UTC.`,
      },
    ],
    rows: records.map(rowOf(clock, singleAccount)),
    noActivity:
      records.length === 0
        ? `There was no activity on ${singleAccount ? "this account" : "these accounts"} in this period.`
        : null,
    totals: totalsOf(records),
    feesPaid: feesPaid.isZero() ? null : formatAmount(feesPaid.toFixed()),
    totalsNote: TOTALS_NOTE,
    notIncluded: NOT_INCLUDED,
  };
};

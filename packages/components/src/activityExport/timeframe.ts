export type TimeframePreset = "this_year" | "last_year" | "last_30_days" | "all_time" | "custom";

export const TIMEFRAME_PRESETS: readonly {
  readonly value: TimeframePreset;
  readonly label: string;
}[] = [
  { value: "this_year", label: "This year" },
  { value: "last_year", label: "Last year" },
  { value: "last_30_days", label: "Last 30 days" },
  { value: "all_time", label: "All time" },
  { value: "custom", label: "Custom dates" },
];

export const toTimeframePreset = (value: string): TimeframePreset | undefined =>
  TIMEFRAME_PRESETS.find(preset => preset.value === value)?.value;

/** A calendar day in the user's time zone, `YYYY-MM-DD`, as a date input holds it. */
export type LocalDate = string;

export type TimeframeChoice = {
  readonly preset: TimeframePreset;
  /** Only read for custom dates. */
  readonly from: LocalDate;
  /** Only read for custom dates. */
  readonly to: LocalDate;
};

/**
 * The days an export covers and the bounds the core is given for them. Both bounds are
 * inclusive and in UTC, to the second (`YYYY-MM-DDTHH:mm:ssZ`):
 * - `fromTimestamp` is the first moment of `fromDate` in the user's time zone: local midnight,
 *   or the first moment that exists when a clock change skips midnight;
 * - `toTimestamp` is one second before the first moment of the day after `toDate`.
 * A day is therefore 23 or 25 hours long when the clocks change on it. Block times are whole
 * seconds, so no block falls between two adjacent days.
 */
export type ResolvedTimeframe = {
  /** Undefined for all time. */
  readonly fromDate: LocalDate | undefined;
  readonly toDate: LocalDate;
  readonly fromTimestamp: string | undefined;
  readonly toTimestamp: string;
};

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

export const toLocalDate = (date: Date): LocalDate =>
  `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

// The first moment of the day `offsetDays` after `day`, in the user's time zone. Undefined when
// `day` is not a real calendar date. A Date built from a local time that a clock change skips
// lands on the first moment after the gap.
const startOfLocalDay = (day: LocalDate, offsetDays = 0): Date | undefined => {
  const match = LOCAL_DATE.exec(day);
  if (!match) {
    return undefined;
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const dayOfMonth = Number(match[3]);
  // Two-digit years and dates such as 2026-02-31 do not survive the round trip.
  if (toLocalDate(new Date(year, monthIndex, dayOfMonth)) !== day) {
    return undefined;
  }
  return new Date(year, monthIndex, dayOfMonth + offsetDays);
};

const toUtcTimestamp = (date: Date) => `${date.toISOString().slice(0, 19)}Z`;

const shiftDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const daysOf = (choice: TimeframeChoice, today: Date): { from?: LocalDate; to: LocalDate } => {
  const year = today.getFullYear();
  const { preset } = choice;
  if (preset === "this_year") {
    return { from: `${pad(year, 4)}-01-01`, to: toLocalDate(today) };
  }
  if (preset === "last_year") {
    return { from: `${pad(year - 1, 4)}-01-01`, to: `${pad(year - 1, 4)}-12-31` };
  }
  if (preset === "last_30_days") {
    return { from: toLocalDate(shiftDays(today, -29)), to: toLocalDate(today) };
  }
  if (preset === "all_time") {
    return { to: toLocalDate(today) };
  }
  return { from: choice.from, to: choice.to };
};

/** Why the chosen dates cannot be exported, or undefined when they can. */
export const timeframeError = (choice: TimeframeChoice): string | undefined => {
  if (choice.preset !== "custom") {
    return undefined;
  }
  if (startOfLocalDay(choice.from) === undefined) {
    return "Enter a start date.";
  }
  if (startOfLocalDay(choice.to) === undefined) {
    return "Enter an end date.";
  }
  // Both are YYYY-MM-DD, which sorts like the dates themselves.
  return choice.from > choice.to ? "The start date is after the end date." : undefined;
};

/** The days and UTC bounds of a choice, or undefined when its dates are not valid. */
export const resolveTimeframe = (
  choice: TimeframeChoice,
  today: Date
): ResolvedTimeframe | undefined => {
  if (timeframeError(choice) !== undefined) {
    return undefined;
  }
  const { from, to } = daysOf(choice, today);
  const start = from === undefined ? undefined : startOfLocalDay(from);
  const nextDay = startOfLocalDay(to, 1);
  if ((from !== undefined && start === undefined) || nextDay === undefined) {
    return undefined;
  }
  return {
    fromDate: from,
    toDate: to,
    fromTimestamp: start === undefined ? undefined : toUtcTimestamp(start),
    toTimestamp: toUtcTimestamp(new Date(nextDay.getTime() - 1000)),
  };
};

/** The days, as the user picked them: "2026-01-01 to 2026-12-11". */
export const describeTimeframe = ({ fromDate, toDate }: ResolvedTimeframe): string =>
  fromDate === undefined ? `Everything up to ${toDate}` : `${fromDate} to ${toDate}`;

const readableUtc = (timestamp: string) => timestamp.replace("T", " ").replace("Z", "");

/** The same span in UTC, which is how the file states every time. */
export const describeUtcWindow = ({ fromTimestamp, toTimestamp }: ResolvedTimeframe): string =>
  fromTimestamp === undefined
    ? `Up to ${readableUtc(toTimestamp)} UTC`
    : `${readableUtc(fromTimestamp)} to ${readableUtc(toTimestamp)} UTC`;

/** For a file name: "2026-01-01-to-2026-12-11" or "all-time-to-2026-12-11". */
export const timeframeFilePart = ({ fromDate, toDate }: ResolvedTimeframe): string =>
  `${fromDate ?? "all-time"}-to-${toDate}`;

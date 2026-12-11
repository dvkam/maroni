import { exportFileName } from "./exportFile";
import {
  type TimeframeChoice,
  describeUtcWindow,
  resolveTimeframe,
  timeframeError,
} from "./timeframe";

const custom = (from: string, to: string): TimeframeChoice => ({ preset: "custom", from, to });

// Time zone rules are read when a date is computed, so each test sets its zone first.
const inZone = (zone: string) => vi.stubEnv("TZ", zone);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resolveTimeframe", () => {
  it("maps a local day to the UTC second it starts at and the last second before the next day", () => {
    inZone("Europe/Berlin");

    expect(resolveTimeframe(custom("2026-06-15", "2026-06-15"), new Date())).toEqual({
      fromDate: "2026-06-15",
      toDate: "2026-06-15",
      fromTimestamp: "2026-06-14T22:00:00Z",
      toTimestamp: "2026-06-15T21:59:59Z",
    });
  });

  it("gives a day on which the clocks change its real length", () => {
    inZone("Europe/Berlin");

    // Clocks go forward at 02:00: the day has 23 hours.
    expect(resolveTimeframe(custom("2026-03-29", "2026-03-29"), new Date())).toMatchObject({
      fromTimestamp: "2026-03-28T23:00:00Z",
      toTimestamp: "2026-03-29T21:59:59Z",
    });
    // Clocks go back at 03:00: the day has 25 hours.
    expect(resolveTimeframe(custom("2026-10-25", "2026-10-25"), new Date())).toMatchObject({
      fromTimestamp: "2026-10-24T22:00:00Z",
      toTimestamp: "2026-10-25T22:59:59Z",
    });
  });

  it("leaves no gap and no overlap between adjacent days across a clock change", () => {
    inZone("Europe/Berlin");

    const saturday = resolveTimeframe(custom("2026-03-28", "2026-03-28"), new Date());
    const sunday = resolveTimeframe(custom("2026-03-29", "2026-03-29"), new Date());

    expect(Date.parse(saturday?.toTimestamp ?? "") + 1000).toBe(
      Date.parse(sunday?.fromTimestamp ?? "")
    );
  });

  it("starts a day whose midnight a clock change skips at its first real moment", () => {
    // In 2018 São Paulo moved its clocks from 00:00 to 01:00 on 4 November.
    inZone("America/Sao_Paulo");

    expect(resolveTimeframe(custom("2018-11-04", "2018-11-04"), new Date())).toMatchObject({
      fromTimestamp: "2018-11-04T03:00:00Z",
      toTimestamp: "2018-11-05T01:59:59Z",
    });
    expect(resolveTimeframe(custom("2018-11-03", "2018-11-03"), new Date())).toMatchObject({
      toTimestamp: "2018-11-04T02:59:59Z",
    });
  });

  it("resolves the presets from the user's calendar", () => {
    inZone("Europe/Berlin");
    // 00:30 on 1 January in Berlin is still the previous year in UTC.
    const today = new Date("2026-12-31T23:30:00Z");
    const choose = (preset: TimeframeChoice["preset"]) =>
      resolveTimeframe({ preset, from: "", to: "" }, today);

    expect(choose("this_year")).toEqual({
      fromDate: "2027-01-01",
      toDate: "2027-01-01",
      fromTimestamp: "2026-12-31T23:00:00Z",
      toTimestamp: "2027-01-01T22:59:59Z",
    });
    expect(choose("last_year")).toMatchObject({ fromDate: "2026-01-01", toDate: "2026-12-31" });
    expect(choose("last_30_days")).toMatchObject({
      fromDate: "2026-12-03",
      toDate: "2027-01-01",
    });
    expect(choose("all_time")).toEqual({
      fromDate: undefined,
      toDate: "2027-01-01",
      fromTimestamp: undefined,
      toTimestamp: "2027-01-01T22:59:59Z",
    });
  });

  it("refuses a start date after the end date", () => {
    inZone("Europe/Berlin");

    expect(timeframeError(custom("2026-05-02", "2026-05-01"))).toBe(
      "The start date is after the end date."
    );
    expect(resolveTimeframe(custom("2026-05-02", "2026-05-01"), new Date())).toBeUndefined();
    expect(timeframeError(custom("2026-05-01", "2026-05-01"))).toBeUndefined();
  });

  it("refuses dates that do not exist or are missing", () => {
    expect(timeframeError(custom("2026-02-31", "2026-03-01"))).toBe("Enter a start date.");
    expect(timeframeError(custom("", "2026-03-01"))).toBe("Enter a start date.");
    expect(timeframeError(custom("2026-03-01", ""))).toBe("Enter an end date.");
    // A preset ignores the date fields.
    expect(timeframeError({ preset: "all_time", from: "", to: "" })).toBeUndefined();
  });
});

describe("describeUtcWindow", () => {
  it("states the bounds in UTC", () => {
    inZone("Europe/Berlin");
    const timeframe = resolveTimeframe(custom("2026-01-01", "2026-12-31"), new Date());

    expect(timeframe && describeUtcWindow(timeframe)).toBe(
      "2025-12-31 23:00:00 to 2026-12-31 22:59:59 UTC"
    );
  });
});

describe("exportFileName", () => {
  it("names the account, network, days and format", () => {
    inZone("Europe/Berlin");
    const timeframe = resolveTimeframe(custom("2025-01-01", "2025-12-31"), new Date());
    if (!timeframe) {
      throw new Error("The time frame should resolve");
    }

    expect(
      exportFileName({
        addresses: ["tz1UZFB9kGauB6F5c2gfJo4aVcvmZ5SkUQ3m"],
        networkName: "mainnet",
        timeframe,
        format: "csv_koinly",
        extension: "csv",
      })
    ).toBe(
      "maroni-activity-tz1UZFB9kGauB6F5c2gfJo4aVcvmZ5SkUQ3m-mainnet-2025-01-01-to-2025-12-31-koinly.csv"
    );
    expect(
      exportFileName({
        addresses: ["tz1UZFB9kGauB6F5c2gfJo4aVcvmZ5SkUQ3m", "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb"],
        networkName: "My Node (local)",
        timeframe: { ...timeframe, fromDate: undefined, fromTimestamp: undefined },
        format: "json",
        extension: "json",
      })
    ).toBe("maroni-activity-2-accounts-my-node-local-all-time-to-2025-12-31.json");
  });
});

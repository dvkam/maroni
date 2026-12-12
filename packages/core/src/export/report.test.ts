import { formatPkh } from "@maroni/tezos";

import { serializeExportRecords } from "./formatters";
import { NOT_INCLUDED } from "./notIncluded";
import { type ActivityReportInput, buildActivityReport } from "./report";
import { type ExportRecord } from "./types";

const ME = "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h";
const MY_OTHER = "tz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf";
const ALICE = "tz1Te4MXuNYxyyuPqmAQdnKwkD8ZgSF9M7d6";
const BAKER = "tz1aRoaRhSpRYvFdyvgWLL6TGyRoGF51wDjM";
const DEX = "KT1QgsqRBXtpBUbtB4er3k7pwxTuSACb62iP";
const USDT = "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o";
const FAKE_USDT = "KT1VaEsVNiBoA56eToEK6n6BcPgh1tdx9eXi";
const NO_METADATA_TOKEN = "KT1K4EwTpbvYN9agJdjpyJm4ZZdhpUNKB3F6";

const record = (fields: Partial<ExportRecord> = {}): ExportRecord => ({
  timestamp: "2026-03-01T10:00:00Z",
  level: 100,
  hash: "ooHash",
  operationId: 1,
  sourceId: 1,
  sourceOrder: 0,
  kind: "transaction",
  direction: "out",
  assetSymbol: "XTZ",
  assetContract: null,
  tokenId: null,
  amount: "1.5",
  amountUnit: "asset",
  feeXtz: "0.0004",
  bakerFeeXtz: "0.0004",
  storageFeeXtz: "0",
  counterparty: ALICE,
  status: "applied",
  network: "mainnet",
  ...fields,
});

const token = (contract: string, symbol: string, fields: Partial<ExportRecord> = {}) =>
  record({
    kind: "token_transfer",
    direction: "in",
    assetSymbol: symbol,
    assetContract: contract,
    tokenId: "0",
    feeXtz: "0",
    bakerFeeXtz: "0",
    ...fields,
  });

const input = (fields: Partial<ActivityReportInput> = {}): ActivityReportInput => ({
  records: [record()],
  accounts: [{ address: ME, label: "Main account" }],
  networkName: "mainnet",
  fromDate: "2026-01-01",
  toDate: "2026-12-11",
  timeZone: "Europe/Berlin",
  producedAt: "2026-12-11T10:00:00.000Z",
  ...fields,
});

const detail = (report: ReturnType<typeof buildActivityReport>, term: string) =>
  report.details.find(entry => entry.term === term)?.description;

const titleFor = (accounts: ActivityReportInput["accounts"], networkName = "mainnet") =>
  buildActivityReport(input({ accounts, networkName })).title;

// The date and time a row shows for a moment in a time zone.
const at = (timestamp: string, timeZone: string) => {
  const [row] = buildActivityReport(input({ records: [record({ timestamp })], timeZone })).rows;
  return [row?.date, row?.time];
};

describe("buildActivityReport", () => {
  it("names the account and the network in its title", () => {
    expect(titleFor([{ address: ME, label: "Main account" }])).toBe(
      "Activity of Main account on mainnet"
    );
    // Without a name, or with a blank one, the address stands in, shortened.
    expect(titleFor([{ address: ME }])).toBe(`Activity of ${formatPkh(ME)} on mainnet`);
    expect(titleFor([{ address: ME, label: "  " }])).toBe(
      `Activity of ${formatPkh(ME)} on mainnet`
    );
    expect(
      titleFor(
        [
          { address: ME, label: "Main account" },
          { address: MY_OTHER, label: "Savings" },
        ],
        "ghostnet"
      )
    ).toBe("Activity of Main account and Savings on ghostnet");
    expect(
      titleFor([
        { address: ME, label: "Main account" },
        { address: MY_OTHER, label: "Savings" },
        { address: ALICE, label: "Shared" },
      ])
    ).toBe("Activity of 3 accounts on mainnet");
  });

  it("states the period, time zone, network, rows and when it was produced", () => {
    const report = buildActivityReport(input({ records: [record(), record({ sourceId: 2 })] }));

    expect(report.details).toEqual([
      { term: "Period", description: "2026-01-01 to 2026-12-11" },
      { term: "Time zone", description: "Europe/Berlin" },
      { term: "Network", description: "mainnet" },
      { term: "Rows", description: "2 rows" },
      { term: "Produced", description: "2026-12-11 11:00 UTC+1 with Maroni" },
    ]);
    expect(report.accounts).toEqual([{ address: ME, label: "Main account" }]);

    const allTime = buildActivityReport(input({ fromDate: undefined }));
    expect(detail(allTime, "Period")).toBe("Everything up to 2026-12-11");
    expect(detail(allTime, "Rows")).toBe("1 row");
  });

  it("shows every time in the chosen time zone with its offset from UTC on that day", () => {
    expect(at("2026-03-01T10:00:00Z", "Europe/Berlin")).toEqual(["2026-03-01", "11:00 UTC+1"]);
    // Summer time.
    expect(at("2026-07-01T10:00:00Z", "Europe/Berlin")).toEqual(["2026-07-01", "12:00 UTC+2"]);
    // Late on New Year's Eve in UTC is already the new year in Berlin.
    expect(at("2025-12-31T23:30:00Z", "Europe/Berlin")).toEqual(["2026-01-01", "00:30 UTC+1"]);
    expect(at("2026-03-01T10:00:00Z", "Asia/Kolkata")).toEqual(["2026-03-01", "15:30 UTC+5:30"]);
    expect(at("2026-03-01T10:00:00Z", "America/New_York")).toEqual(["2026-03-01", "05:00 UTC−5"]);
    expect(at("2026-03-01T10:00:00Z", "UTC")).toEqual(["2026-03-01", "10:00 UTC"]);
  });

  it("falls back to UTC for a time zone it does not know, and says so", () => {
    const report = buildActivityReport(input({ timeZone: "Mars/Olympus_Mons" }));

    expect(detail(report, "Time zone")).toBe("UTC");
    expect(report.rows[0]?.time).toBe("10:00 UTC");
    expect(report.caveats).toEqual([{ kind: "time_zone", text: "Times are in UTC." }]);
  });

  it("says what happened in plain words for every kind of row the export writes", () => {
    const rows: [Partial<ExportRecord>, string, string | null][] = [
      [{ direction: "in", feeXtz: "0" }, "Received", "+1.5"],
      [{ direction: "out" }, "Sent", "−1.5"],
      [{ direction: "self", counterparty: MY_OTHER }, "Moved between these accounts", "1.5"],
      [{ direction: "fee_only", amount: "0" }, "Paid a fee", null],
      [
        { kind: "contract_call", direction: "fee_only", amount: "0", counterparty: DEX },
        "Called a contract",
        null,
      ],
      [
        { kind: "delegation", direction: "fee_only", amount: "0", counterparty: BAKER },
        "Delegated",
        null,
      ],
      [
        { kind: "delegation", direction: "fee_only", amount: "0", counterparty: null },
        "Stopped delegating",
        null,
      ],
      [{ kind: "origination", direction: "out", counterparty: DEX }, "Created a contract", "−1.5"],
      [
        { kind: "reveal", direction: "fee_only", amount: "0", counterparty: null },
        "Revealed the account's public key",
        null,
      ],
      [{ kind: "stake", direction: "self", counterparty: BAKER }, "Staked", "1.5"],
      [{ kind: "unstake", direction: "self", counterparty: BAKER }, "Unstaked", "1.5"],
      [
        { kind: "finalize_unstake", direction: "self", counterparty: null },
        "Finalized an unstake",
        "1.5",
      ],
      [{ kind: "token_transfer", direction: "in", feeXtz: "0" }, "Received", "+1.5"],
      [{ kind: "token_transfer", direction: "out", feeXtz: "0" }, "Sent", "−1.5"],
      [
        { kind: "smart_rollup_execute", direction: "fee_only", amount: "0" },
        "Smart rollup execute",
        null,
      ],
      // An operation that did not apply moved nothing, and still cost its fee.
      [{ direction: "out", status: "failed", amount: "0" }, "Sent (failed)", null],
      [
        { kind: "contract_call", direction: "fee_only", amount: "0", status: "backtracked" },
        "Called a contract (failed)",
        null,
      ],
    ];

    const report = buildActivityReport(
      input({
        records: rows.map(([fields]) => record(fields)),
        accounts: [{ address: ME }, { address: MY_OTHER }],
      })
    );

    expect(report.rows.map(({ description, amount }) => [description, amount])).toEqual(
      rows.map(([, description, amount]) => [description, amount])
    );
    // The asset shows only next to an amount.
    expect(report.rows.map(({ asset }) => asset)).toEqual(
      rows.map(([, , amount]) => (amount === null ? null : "XTZ"))
    );
    // With one account, a move to itself is not a move between accounts.
    expect(
      buildActivityReport(input({ records: [record({ direction: "self", counterparty: ME })] }))
        .rows[0]?.description
    ).toBe("Sent to the same account");
  });

  it("shows the operation, the counterparty and the fee of each row as they are", () => {
    const [sent, transfer] = buildActivityReport(
      input({
        records: [
          record({ amount: "1234567.000000000000000001", feeXtz: "0.001234" }),
          token(USDT, "USDt", { hash: "", operationId: null, counterparty: null }),
        ],
      })
    ).rows;

    expect(sent).toEqual({
      date: "2026-03-01",
      time: "11:00 UTC+1",
      description: "Sent",
      operation: "ooHash",
      counterparty: ALICE,
      amount: "−1,234,567.000000000000000001",
      asset: "XTZ",
      fee: "0.001234",
    });
    expect(transfer).toMatchObject({
      operation: null,
      counterparty: null,
      amount: "+1.5",
      asset: "USDt",
      fee: null,
    });
  });

  it("totals what came in and went out per asset, apart from moves inside the accounts and failures", () => {
    const report = buildActivityReport(
      input({
        records: [
          record({ direction: "in", amount: "1.5", feeXtz: "0" }),
          record({ direction: "in", amount: "2" }),
          record({ direction: "out", amount: "0.5", feeXtz: "0.001" }),
          // Neither counts: the tez stayed in the accounts, or nothing moved.
          record({ direction: "self", amount: "100", counterparty: MY_OTHER }),
          record({ kind: "stake", direction: "self", amount: "50" }),
          record({ direction: "out", status: "failed", amount: "7", feeXtz: "0.002" }),
          // Two tokens call themselves USDt; each is totalled on its own.
          token(USDT, "USDt", { amount: "10" }),
          token(FAKE_USDT, "USDt", { direction: "out", amount: "3" }),
          token(NO_METADATA_TOKEN, NO_METADATA_TOKEN, { amount: "5216", amountUnit: "base_units" }),
          // An amount that is not a number makes every total of its token unreliable.
          token(DEX, "LP", { amount: "12" }),
          token(DEX, "LP", { amount: "lots" }),
        ],
      })
    );

    expect(report.totals).toEqual([
      { asset: "XTZ", received: "3.5", sent: "0.5" },
      { asset: `${NO_METADATA_TOKEN} (base units)`, received: "5,216", sent: "0" },
      { asset: `USDt (${formatPkh(FAKE_USDT)} #0)`, received: "0", sent: "3" },
      { asset: `USDt (${formatPkh(USDT)} #0)`, received: "10", sent: "0" },
    ]);
    // Fees count whether or not the operation applied: they were paid.
    expect(report.feesPaid).toBe("0.0042");
    expect(report.totalsNote).toBe(
      "Totals count what came in from and went out to other accounts. Tez and tokens moved " +
        "between the accounts of this report, staked or unstaked, and operations that failed " +
        "are not counted."
    );
  });

  it("states what the export leaves out and how to read amounts in base units", () => {
    const plain = buildActivityReport(input());
    expect(plain.notIncluded).toEqual(NOT_INCLUDED);
    // The same list the dialog shows for every other format.
    expect(plain.notIncluded).toEqual(
      serializeExportRecords([record()], "csv_standard", {
        networkName: "mainnet",
        generatedAt: "2026-12-11T10:00:00.000Z",
        addresses: [ME],
      }).notIncluded
    );
    expect(plain.caveats).toEqual([
      {
        kind: "time_zone",
        text: "Times are in the Europe/Berlin time zone, each with its offset from UTC.",
      },
    ]);

    const withBaseUnits = buildActivityReport(
      input({
        records: [
          record(),
          token(NO_METADATA_TOKEN, NO_METADATA_TOKEN, { amount: "5216", amountUnit: "base_units" }),
        ],
      })
    );
    expect(withBaseUnits.caveats.map(({ kind }) => kind)).toEqual(["base_units", "time_zone"]);
    expect(withBaseUnits.caveats[0]?.text).toBe(
      "Amounts marked (base units) are in the token's smallest unit, because its decimals are " +
        "unknown. They are not whole tokens."
    );
    expect(withBaseUnits.rows[1]).toMatchObject({
      amount: "+5,216",
      asset: `${NO_METADATA_TOKEN} (base units)`,
    });
  });

  it("says there was no activity when the period has none", () => {
    const single = buildActivityReport(input({ records: [] }));

    expect(single.rows).toEqual([]);
    expect(single.noActivity).toBe("There was no activity on this account in this period.");
    expect(single.totals).toEqual([]);
    expect(single.feesPaid).toBeNull();
    expect(detail(single, "Rows")).toBe("0 rows");
    expect(single.notIncluded).toEqual(NOT_INCLUDED);

    const several = buildActivityReport(
      input({ records: [], accounts: [{ address: ME }, { address: MY_OTHER }] })
    );
    expect(several.noActivity).toBe("There was no activity on these accounts in this period.");
    expect(buildActivityReport(input()).noActivity).toBeNull();
  });

  it("keeps text from outside the app exactly as it came, for the renderer to show as text", () => {
    const hostile = `<img src=x onerror=alert(1)></style>"'&`;
    const report = buildActivityReport(
      input({
        records: [token(USDT, hostile, { counterparty: hostile, hash: hostile })],
        accounts: [{ address: ME, label: hostile }],
        networkName: hostile,
      })
    );

    expect(report.title).toBe(`Activity of ${hostile} on ${hostile}`);
    expect(report.subject).toBe(hostile);
    expect(report.rows[0]).toMatchObject({
      operation: hostile,
      counterparty: hostile,
      asset: hostile,
    });
  });
});

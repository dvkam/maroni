import { EtherlinkMichelsonNetworks, MAINNET } from "@maroni/tezos";
import {
  type RawTzktTokenTransfer,
  type RevealOperation,
  type TokenTransferOperation,
  type TransactionOperation,
  type TzktOperationStreamPage,
} from "@maroni/tzkt";

import { csvCell, escapeHtml } from "./formatters";
import { normalizeHistory } from "./normalize";
import { streamOperations } from "./streamOperations";
import { type ExportDeps, type ExportMeta, type ExportRecord } from "./types";
import { exportAccountHistory, fetchExportRecords, serializeExportRecords } from ".";

const ME = "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h";
const MY_OTHER = "tz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf";
const ALICE = "tz1Te4MXuNYxyyuPqmAQdnKwkD8ZgSF9M7d6";
const DEX = "KT1TxqZ8QtKvLu3V3JH7Gx58n7Co8pgtpQU5";
const USD_TOKEN = "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o";

const transaction = (
  fields: Partial<TransactionOperation> & { id: number }
): TransactionOperation => ({
  type: "transaction",
  level: 100,
  hash: `op${fields.id}`,
  counter: 1,
  status: "applied",
  sender: { address: ME },
  target: { address: ALICE },
  amount: 1_500_000,
  timestamp: "2026-03-01T10:00:00Z",
  bakerFee: 400,
  storageFee: 0,
  allocationFee: 0,
  ...fields,
});

const reveal = (fields: Partial<RevealOperation> & { id: number }): RevealOperation => ({
  type: "reveal",
  level: 90,
  hash: `op${fields.id}`,
  counter: 1,
  status: "applied",
  sender: { address: ME },
  timestamp: "2026-02-28T09:00:00Z",
  bakerFee: 250,
  ...fields,
});

const transfer = (
  fields: Partial<RawTzktTokenTransfer> & { id: number; symbol?: string; decimals?: string }
): RawTzktTokenTransfer => {
  const { symbol = "USDt", decimals = "6", ...rest } = fields;
  return {
    amount: "2500000",
    token: {
      id: 1,
      contract: { address: USD_TOKEN },
      tokenId: "0",
      standard: "fa2",
      metadata: { symbol, decimals },
    },
    from: { address: ME },
    to: { address: DEX },
    level: 100,
    timestamp: "2026-03-01T10:00:00Z",
    ...rest,
  };
};

const asStreamed = (item: RawTzktTokenTransfer): TokenTransferOperation => ({
  ...item,
  type: "token_transfer",
});

const page = (operations: TzktOperationStreamPage["operations"], hasMore = false) => ({
  operations,
  nextOpLastId: operations.at(-1)?.id,
  hasMore,
});

const meta: ExportMeta = {
  networkName: "mainnet",
  generatedAt: "2026-12-11T08:00:00.000Z",
  addresses: [ME],
};

const record = (fields: Partial<ExportRecord> = {}): ExportRecord => ({
  timestamp: "2026-03-01T10:00:00Z",
  level: 100,
  hash: "op1",
  sourceId: 1,
  sourceOrder: 0,
  kind: "transaction",
  direction: "out",
  assetSymbol: "XTZ",
  assetContract: null,
  tokenId: null,
  amount: "1.5",
  feeXtz: "0.0004",
  bakerFeeXtz: "0.0004",
  storageFeeXtz: "0",
  counterparty: ALICE,
  status: "applied",
  network: "mainnet",
  ...fields,
});

const lines = (content: string) => content.trimEnd().split("\r\n");

describe("streamOperations", () => {
  it("pages operations and token transfers with their own cursors and keeps every leg of a swap", async () => {
    const swap = transaction({ id: 50, target: { address: DEX }, amount: 0 });
    const fullTransferPage = Array.from({ length: 1000 }, (_, index) =>
      asStreamed(transfer({ id: 9000 - index }))
    );
    const legOut = transfer({ id: 700, transactionId: 50 });
    const legIn = transfer({
      id: 701,
      transactionId: 50,
      symbol: "kUSD",
      decimals: "18",
      amount: "3000000000000000000",
      from: { address: DEX },
      to: { address: ME },
    });
    const fetchOperationPage = vi
      .fn<NonNullable<ExportDeps["fetchOperationPage"]>>()
      .mockResolvedValueOnce(page([transaction({ id: 60 }), swap], true))
      .mockResolvedValueOnce(page([reveal({ id: 10 })]));
    const fetchTransferPage = vi
      .fn<NonNullable<ExportDeps["fetchTransferPage"]>>()
      .mockResolvedValueOnce(fullTransferPage)
      // The swap's outgoing leg also shows up as a transfer of the account.
      .mockResolvedValueOnce([asStreamed(legOut)]);
    const fetchRelatedTransfers = vi
      .fn<NonNullable<ExportDeps["fetchRelatedTransfers"]>>()
      .mockResolvedValue([legOut, legIn]);
    const onProgress = vi.fn<(progress: { fetched: number; page: number }) => void>();

    const history = await streamOperations(
      {
        addresses: [ME],
        network: MAINNET,
        fromTimestamp: "2026-01-01T00:00:00Z",
        toTimestamp: "2026-12-31T23:59:59Z",
        onProgress,
      },
      { fetchOperationPage, fetchTransferPage, fetchRelatedTransfers }
    );

    const timeframe = {
      fromTimestamp: "2026-01-01T00:00:00Z",
      toTimestamp: "2026-12-31T23:59:59Z",
    };
    expect(fetchOperationPage).toHaveBeenNthCalledWith(
      1,
      [ME],
      MAINNET,
      expect.objectContaining({ opLastId: undefined, limit: 1000, ...timeframe })
    );
    expect(fetchOperationPage).toHaveBeenNthCalledWith(
      2,
      [ME],
      MAINNET,
      expect.objectContaining({ opLastId: 50 })
    );
    expect(fetchTransferPage).toHaveBeenNthCalledWith(
      1,
      [ME],
      MAINNET,
      expect.objectContaining({ offset: undefined, limit: 1000, ...timeframe })
    );
    // The transfer cursor is a transfer id, never an operation id.
    expect(fetchTransferPage).toHaveBeenNthCalledWith(
      2,
      [ME],
      MAINNET,
      expect.objectContaining({ offset: { cr: 8001 } })
    );
    expect(fetchRelatedTransfers).toHaveBeenCalledWith([60, 50], MAINNET, undefined);

    expect(history.operations.map(operation => operation.id)).toEqual([60, 50, 10]);
    expect(history.transfersByOperation.get(50)).toEqual([legOut, legIn]);
    expect(history.otherTransfers).toHaveLength(1000);
    expect(onProgress).toHaveBeenLastCalledWith({ fetched: 2 + 1 + 1000 + 1 + 2, page: 5 });
  });

  it("stops between pages when the export is cancelled", async () => {
    const controller = new AbortController();
    const fetchOperationPage = vi
      .fn<NonNullable<ExportDeps["fetchOperationPage"]>>()
      .mockImplementationOnce(async () => {
        controller.abort();
        return Promise.resolve(page([transaction({ id: 60 })], true));
      });
    const fetchTransferPage = vi.fn<NonNullable<ExportDeps["fetchTransferPage"]>>();

    await expect(
      streamOperations(
        { addresses: [ME], network: MAINNET, signal: controller.signal },
        { fetchOperationPage, fetchTransferPage }
      )
    ).rejects.toThrow(expect.objectContaining({ name: "AbortError" }));

    expect(fetchOperationPage).toHaveBeenCalledTimes(1);
    expect(fetchTransferPage).not.toHaveBeenCalled();
  });
});

const normalize = (
  operations: TzktOperationStreamPage["operations"],
  transfersByOperation = new Map<number, RawTzktTokenTransfer[]>(),
  otherTransfers: RawTzktTokenTransfer[] = []
) =>
  normalizeHistory({ operations, transfersByOperation, otherTransfers }, [ME, MY_OTHER], "mainnet");

const deps = () => ({
  fetchOperationPage: vi
    .fn<NonNullable<ExportDeps["fetchOperationPage"]>>()
    .mockResolvedValue(page([transaction({ id: 1 })])),
  fetchTransferPage: vi.fn<NonNullable<ExportDeps["fetchTransferPage"]>>().mockResolvedValue([]),
  fetchRelatedTransfers: vi
    .fn<NonNullable<ExportDeps["fetchRelatedTransfers"]>>()
    .mockResolvedValue([]),
});

describe("normalizeHistory", () => {
  it("reports fees once, on the operation's own row, and only when the wallet paid them", () => {
    const sent = transaction({ id: 1, bakerFee: 400, storageFee: 1000, allocationFee: 64250 });
    const received = transaction({
      id: 2,
      sender: { address: ALICE },
      target: { address: ME },
      bakerFee: 999,
      timestamp: "2026-03-02T10:00:00Z",
    });
    const swap = transaction({
      id: 3,
      target: { address: DEX },
      amount: 0,
      parameter: { entrypoint: "swap" },
      timestamp: "2026-03-03T10:00:00Z",
    });
    const at = { timestamp: "2026-03-03T10:00:00Z" };
    const legs = [
      transfer({ id: 700, transactionId: 3, ...at }),
      // A leg between the exchange and somebody else is not the wallet's business.
      transfer({
        id: 701,
        transactionId: 3,
        from: { address: DEX },
        to: { address: ALICE },
        ...at,
      }),
      transfer({
        id: 702,
        transactionId: 3,
        ...at,
        symbol: "kUSD",
        decimals: "18",
        amount: "3000000000000000000",
        from: { address: DEX },
        to: { address: ME },
      }),
    ];

    const records = normalize([swap, received, sent], new Map([[3, legs]]));

    expect(
      records.map(
        ({
          kind,
          direction,
          amount,
          assetSymbol,
          feeXtz,
          bakerFeeXtz,
          storageFeeXtz,
          sourceOrder,
        }) => ({
          kind,
          direction,
          amount,
          assetSymbol,
          feeXtz,
          bakerFeeXtz,
          storageFeeXtz,
          sourceOrder,
        })
      )
    ).toEqual([
      {
        kind: "transaction",
        direction: "out",
        amount: "1.5",
        assetSymbol: "XTZ",
        feeXtz: "0.06565",
        bakerFeeXtz: "0.0004",
        storageFeeXtz: "0.06525",
        sourceOrder: 0,
      },
      {
        kind: "transaction",
        direction: "in",
        amount: "1.5",
        assetSymbol: "XTZ",
        feeXtz: "0",
        bakerFeeXtz: "0",
        storageFeeXtz: "0",
        sourceOrder: 0,
      },
      {
        kind: "contract_call",
        direction: "fee_only",
        amount: "0",
        assetSymbol: "XTZ",
        feeXtz: "0.0004",
        bakerFeeXtz: "0.0004",
        storageFeeXtz: "0",
        sourceOrder: 0,
      },
      {
        kind: "token_transfer",
        direction: "out",
        amount: "2.5",
        assetSymbol: "USDt",
        feeXtz: "0",
        bakerFeeXtz: "0",
        storageFeeXtz: "0",
        sourceOrder: 1,
      },
      {
        kind: "token_transfer",
        direction: "in",
        amount: "3",
        assetSymbol: "kUSD",
        feeXtz: "0",
        bakerFeeXtz: "0",
        storageFeeXtz: "0",
        sourceOrder: 2,
      },
    ]);
    expect(records[3]).toMatchObject({
      hash: "op3",
      assetContract: USD_TOKEN,
      tokenId: "0",
      counterparty: DEX,
    });
  });

  it("orders rows that share a timestamp the same way every time", () => {
    const same = { timestamp: "2026-03-01T10:00:00Z", level: 100 };
    const first = normalize([
      transaction({ id: 9, hash: "opB", ...same }),
      transaction({ id: 7, hash: "opA", ...same }),
      transaction({ id: 8, hash: "opA", ...same }),
    ]);
    const second = normalize([
      transaction({ id: 8, hash: "opA", ...same }),
      transaction({ id: 9, hash: "opB", ...same }),
      transaction({ id: 7, hash: "opA", ...same }),
    ]);

    expect(first.map(({ sourceId }) => sourceId)).toEqual([7, 8, 9]);
    expect(second).toEqual(first);
  });

  it("shows reveals, failed operations, own transfers and standalone token transfers for what they are", () => {
    const records = normalize(
      [
        reveal({ id: 1 }),
        transaction({ id: 2, status: "failed", timestamp: "2026-03-02T10:00:00Z" }),
        transaction({ id: 3, target: { address: MY_OTHER }, timestamp: "2026-03-03T10:00:00Z" }),
      ],
      new Map(),
      [
        transfer({
          id: 800,
          from: { address: ALICE },
          to: { address: ME },
          symbol: "=SUM(A1)",
          timestamp: "2026-03-04T10:00:00Z",
        }),
      ]
    );

    expect(
      records.map(({ kind, direction, amount, feeXtz, hash, status }) => [
        kind,
        direction,
        amount,
        feeXtz,
        hash,
        status,
      ])
    ).toEqual([
      ["reveal", "fee_only", "0", "0.00025", "op1", "applied"],
      // Nothing moved, but the baker fee was still paid.
      ["transaction", "out", "0", "0.0004", "op2", "failed"],
      ["transaction", "self", "1.5", "0.0004", "op3", "applied"],
      ["token_transfer", "in", "2.5", "0", "", "applied"],
    ]);
  });
});

describe("serializeExportRecords", () => {
  const swapRows = [
    record({
      hash: "op3",
      sourceId: 3,
      kind: "contract_call",
      direction: "fee_only",
      amount: "0",
      counterparty: DEX,
    }),
    record({
      hash: "op3",
      sourceId: 700,
      sourceOrder: 1,
      kind: "token_transfer",
      assetSymbol: "USDt",
      assetContract: USD_TOKEN,
      tokenId: "0",
      amount: "2.5",
      feeXtz: "0",
      counterparty: DEX,
    }),
    record({
      hash: "op3",
      sourceId: 702,
      sourceOrder: 2,
      kind: "token_transfer",
      direction: "in",
      assetSymbol: "kUSD",
      assetContract: DEX,
      tokenId: "0",
      amount: "3",
      feeXtz: "0",
      counterparty: DEX,
    }),
  ];
  const rows = [
    record(),
    record({
      hash: "op2",
      sourceId: 2,
      direction: "in",
      amount: "4",
      feeXtz: "0",
      timestamp: "2026-03-02T15:04:05Z",
    }),
    ...swapRows,
    record({
      hash: "op4",
      sourceId: 4,
      kind: "delegation",
      direction: "fee_only",
      amount: "0",
      feeXtz: "0.0003",
    }),
    record({
      hash: "op5",
      sourceId: 5,
      kind: "stake",
      direction: "self",
      amount: "10",
      feeXtz: "0",
    }),
  ];

  it("writes the Koinly columns with sent, received and fee in their places", () => {
    const artifact = serializeExportRecords(rows, "csv_koinly", meta);

    expect(artifact).toMatchObject({
      filename: "maroni-activity-mainnet-2026-12-11-koinly.csv",
      mimeType: "text/csv",
      recordCount: rows.length,
    });
    expect(lines(artifact.content)).toEqual([
      "Date,Sent Amount,Sent Currency,Received Amount,Received Currency,Fee Amount,Fee Currency,Net Worth Amount,Net Worth Currency,Label,Description,TxHash",
      `2026-03-01 10:00:00 UTC,1.5,XTZ,,,0.0004,XTZ,,,,transaction ${ALICE},op1`,
      `2026-03-02 15:04:05 UTC,,,4,XTZ,,,,,,transaction ${ALICE},op2`,
      // The swap is one trade: what went out, what came in, and the fee of the call.
      `2026-03-01 10:00:00 UTC,2.5,USDt,3,kUSD,0.0004,XTZ,,,,token_transfer ${DEX},op3`,
      `2026-03-01 10:00:00 UTC,0.0003,XTZ,,,,,,,cost,delegation ${ALICE},op4`,
    ]);
  });

  it("writes the CoinTracker columns with received before sent", () => {
    const artifact = serializeExportRecords(rows, "csv_cointracker", meta);

    expect(artifact.filename).toBe("maroni-activity-mainnet-2026-12-11-cointracker.csv");
    expect(lines(artifact.content)).toEqual([
      "Date,Received Quantity,Received Currency,Sent Quantity,Sent Currency,Fee Amount,Fee Currency,Tag",
      "03/01/2026 10:00:00,,,1.5,XTZ,0.0004,XTZ,",
      "03/02/2026 15:04:05,4,XTZ,,,,,",
      "03/01/2026 10:00:00,3,kUSD,2.5,USDt,0.0004,XTZ,",
      "03/01/2026 10:00:00,,,0.0003,XTZ,,,",
    ]);
  });

  it("writes every field in the standard CSV and defuses spreadsheet formulas", () => {
    const hostile = record({
      assetSymbol: '=HYPERLINK("https://example.test","x")',
      counterparty: " =1+1",
      kind: "-1+cmd",
      amount: "-2.5",
      hash: "@SUM(A1)",
    });

    const [header, row] = lines(serializeExportRecords([hostile], "csv_standard", meta).content);

    expect(header).toBe(
      "timestamp,level,hash,sourceId,sourceOrder,kind,direction,assetSymbol,assetContract,tokenId,amount,feeXtz,bakerFeeXtz,storageFeeXtz,counterparty,status,network"
    );
    expect(row).toBe(
      `2026-03-01T10:00:00Z,100,'@SUM(A1),1,0,'-1+cmd,out,"'=HYPERLINK(""https://example.test"",""x"")",,,-2.5,0.0004,0.0004,0,' =1+1,applied,mainnet`
    );
    for (const format of ["csv_koinly", "csv_cointracker"] as const) {
      const content = serializeExportRecords([hostile], format, meta).content;
      expect(content).not.toMatch(/(^|,)=HYPERLINK/m);
      expect(content).not.toMatch(/(^|,)@SUM/m);
    }
  });

  it("quotes cells only where the CSV format needs it", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(-12.5)).toBe("-12.5");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("\tx")).toBe("'\tx");
  });

  it("writes JSON with a schema version and the rows as they are", () => {
    const artifact = serializeExportRecords(rows, "json", meta);
    const parsed: unknown = JSON.parse(artifact.content);

    expect(artifact).toMatchObject({
      filename: "maroni-activity-mainnet-2026-12-11.json",
      mimeType: "application/json",
    });
    expect(parsed).toEqual({
      schemaVersion: 1,
      network: "mainnet",
      generatedAt: meta.generatedAt,
      addresses: [ME],
      records: rows,
    });
  });

  it("writes a printable page with no scripts or outside assets and every value escaped", () => {
    const payload = `<img src=x onerror=alert(1)>"'&`;
    const artifact = serializeExportRecords(
      [record({ assetSymbol: payload, counterparty: payload, kind: payload, hash: payload })],
      "pdf_print",
      { ...meta, networkName: payload, addresses: [payload] }
    );

    expect(artifact).toMatchObject({ mimeType: "text/html", recordCount: 1 });
    expect(artifact.filename).toMatch(/^maroni-activity-[a-z0-9-]+-2026-12-11\.html$/);
    expect(artifact.content).not.toMatch(/<(img|script|link|iframe|object)\b/);
    expect(artifact.content).not.toContain("://");
    expect(artifact.content).toContain(escapeHtml(payload));
    expect(escapeHtml(payload)).toBe("&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;");
    expect(artifact.content).toContain("font-variant-numeric:tabular-nums");
  });
});

describe("exportAccountHistory", () => {
  it("fetches, normalizes and renders in one call", async () => {
    const artifact = await exportAccountHistory(
      { addresses: [ME], network: MAINNET, format: "csv_standard" },
      deps()
    );

    expect(artifact.recordCount).toBe(1);
    expect(artifact.filename).toMatch(/^maroni-activity-mainnet-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(lines(artifact.content)[1]).toContain(`op1,1,0,transaction,out,XTZ,,,1.5,0.0004`);
  });

  it("refuses a network without an indexer before making any request", async () => {
    const calls = deps();
    const [etherlink] = EtherlinkMichelsonNetworks;
    if (etherlink === undefined) {
      throw new Error("Expected an Etherlink Michelson network to test with.");
    }

    await expect(
      fetchExportRecords({ addresses: [ME], network: etherlink }, calls)
    ).rejects.toThrow("Activity export is not available on this network.");

    expect(calls.fetchOperationPage).not.toHaveBeenCalled();
    expect(calls.fetchTransferPage).not.toHaveBeenCalled();
    expect(calls.fetchRelatedTransfers).not.toHaveBeenCalled();
  });
});

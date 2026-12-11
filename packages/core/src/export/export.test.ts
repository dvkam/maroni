import { EtherlinkMichelsonNetworks, MAINNET, mockImplicitAddress } from "@maroni/tezos";
import {
  type OriginationOperation,
  type RawTzktTokenMetadata,
  type RawTzktTokenTransfer,
  type RevealOperation,
  type TokenTransferOperation,
  type TransactionOperation,
  type TzktOperationStreamPage,
} from "@maroni/tzkt";

import {
  COINTRACKER_MAX_ROWS,
  type FileLimits,
  KOINLY_MAX_BYTES,
  cointrackerLimitCaveat,
  csvCell,
  escapeHtml,
  koinlyLimitCaveat,
  serializeWithLimits,
} from "./formatters";
import { streamOperations } from "./streamOperations";
import { type ExportDeps, type ExportFormat, type ExportMeta, type ExportRecord } from "./types";
import { exportAccountHistory, fetchExportRecords, serializeExportRecords } from ".";

const ME = "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h";
const MY_OTHER = "tz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf";
const ALICE = "tz1Te4MXuNYxyyuPqmAQdnKwkD8ZgSF9M7d6";
const SELLER = mockImplicitAddress(3).pkh;
const ARTIST = mockImplicitAddress(4).pkh;
const TREASURY = mockImplicitAddress(5).pkh;
const SOMEONE = mockImplicitAddress(6).pkh;
const DEX = "KT1TxqZ8QtKvLu3V3JH7Gx58n7Co8pgtpQU5";
const MARKET = "KT1WvzYHCNBvDSdwafTHv7nJ1dWmZ8GCYuuC";
const NFT_CONTRACT = "KT1TXcPFdWmZcYzMoECYfZrGXixk1bKg1GDx";
const CLAIM = "KT1Aq4wWmVanpQhq4TTfjZXB5AjFpx15iQMM";
// Both are listed in `verifiedTokens`.
const USD_TOKEN = "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o";
const KUSD_TOKEN = "KT1K9gCRgaLRFKTErYt1wVxA3Frb9FjasjTV";
// Neither is.
const FAKE_XTZ = "KT1KxtxZwMCpzXFQKBbEBD7DNtASQ7in42AG";
const FAKE_USDC = "KT1VEFQvE5f1Nw5noS4zb4CV2DXEMguqNhWw";
const NO_METADATA_TOKEN = "KT1NEa7CmaLaWgHNi6LkRi5Z1f4oHfdzRdGA";

const HEAD = "2026-12-11T09:41:07Z";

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

const origination = (
  fields: Partial<OriginationOperation> & { id: number }
): OriginationOperation => ({
  type: "origination",
  level: 15816286,
  hash: `op${fields.id}`,
  counter: 245436855,
  status: "applied",
  sender: { address: ME },
  timestamp: "2026-11-14T20:31:07Z",
  bakerFee: 390,
  storageFee: 22000,
  allocationFee: 64250,
  contractBalance: 1_000_000,
  originatedContract: {
    address: "KT1QgsqRBXtpBUbtB4er3k7pwxTuSACb62iP",
    codeHash: 1211425335,
    typeHash: 1701308944,
  },
  ...fields,
});

const transfer = (
  fields: Partial<RawTzktTokenTransfer> & {
    id: number;
    symbol?: string;
    decimals?: string;
    contract?: string;
  }
): RawTzktTokenTransfer => {
  const { symbol = "USDt", decimals = "6", contract = USD_TOKEN, ...rest } = fields;
  return {
    amount: "2500000",
    token: {
      id: 1,
      contract: { address: contract },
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

// The rows TzKT returns for an NFT bought on a marketplace, shaped after
// ooQJwZ9YERn3qRK1rgbM6fAoHk7MdgwA4VDqMgpW1qJM9MANp82: the buyer pays the marketplace, which
// has the token contract move the NFT and pays the treasury, the artist and the seller. The
// buyer's balance fell by 25.018591 tez: the price, the baker fee and the storage fee of the
// internal token transfer.
const PURCHASE_HASH = "ooQJwZ9YERn3qRK1rgbM6fAoHk7MdgwA4VDqMgpW1qJM9MANp82";
const PURCHASE_TIME = "2026-12-11T04:01:46Z";

const purchase = (firstId: number): TransactionOperation[] => {
  const shared = {
    hash: PURCHASE_HASH,
    counter: 81961115,
    level: 16189111,
    timestamp: PURCHASE_TIME,
  };
  const internal = {
    ...shared,
    initiator: { address: ME },
    sender: { alias: "objkt.com Marketplace v2", address: MARKET },
    bakerFee: 0,
  };
  return [
    transaction({
      id: firstId,
      ...shared,
      target: { alias: "objkt.com Marketplace v2", address: MARKET },
      amount: 25_000_000,
      bakerFee: 1841,
      parameter: { entrypoint: "fulfill_ask", value: { proxy: null, ask_id: "3372593" } },
    }),
    transaction({
      id: firstId + 1,
      ...internal,
      target: { address: NFT_CONTRACT },
      amount: 0,
      storageFee: 16750,
      parameter: { entrypoint: "transfer" },
    }),
    transaction({ id: firstId + 2, ...internal, target: { address: TREASURY }, amount: 625_000 }),
    transaction({ id: firstId + 3, ...internal, target: { address: ARTIST }, amount: 2_500_000 }),
    transaction({ id: firstId + 4, ...internal, target: { address: SELLER }, amount: 21_875_000 }),
  ];
};

const nftTransfer = (id: number, transactionId: number): RawTzktTokenTransfer => ({
  id,
  level: 16189111,
  timestamp: PURCHASE_TIME,
  token: {
    id: 378276045389825,
    contract: { address: NFT_CONTRACT },
    tokenId: "3",
    standard: "fa2",
    totalSupply: "12",
    metadata: { name: "Sunday night", symbol: "OBJKTCOM", decimals: "0" },
  },
  from: { address: SELLER },
  to: { address: ME },
  amount: "1",
  transactionId,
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

const lines = (content: string) => content.trimEnd().split("\r\n");

// The byte order mark, from its code point: the formatter turns an escape into the bare character.
const BOM = String.fromCodePoint(0xfeff);

// TzKT calls that return the given history: the operations as one page, token transfers caused
// by them, and token transfers of the account.
const historyDeps = (
  operations: TzktOperationStreamPage["operations"],
  related: RawTzktTokenTransfer[] = [],
  streamed: RawTzktTokenTransfer[] = []
) => ({
  fetchHeadTimestamp: vi
    .fn<NonNullable<ExportDeps["fetchHeadTimestamp"]>>()
    .mockResolvedValue(HEAD),
  fetchOperationPage: vi
    .fn<NonNullable<ExportDeps["fetchOperationPage"]>>()
    .mockResolvedValue(page(operations)),
  fetchTransferPage: vi
    .fn<NonNullable<ExportDeps["fetchTransferPage"]>>()
    .mockResolvedValue(streamed.map(asStreamed)),
  fetchRelatedTransfers: vi
    .fn<NonNullable<ExportDeps["fetchRelatedTransfers"]>>()
    .mockResolvedValue(related),
});

const exportRows = async (
  operations: TzktOperationStreamPage["operations"],
  related: RawTzktTokenTransfer[] = [],
  streamed: RawTzktTokenTransfer[] = []
) =>
  fetchExportRecords(
    { addresses: [ME, MY_OTHER], network: MAINNET },
    historyDeps(operations, related, streamed)
  );

const ledger = (records: readonly ExportRecord[]) =>
  records.map(
    ({
      kind,
      direction,
      amount,
      assetSymbol,
      feeXtz,
      bakerFeeXtz,
      storageFeeXtz,
      counterparty,
    }) => [kind, direction, amount, assetSymbol, feeXtz, bakerFeeXtz, storageFeeXtz, counterparty]
  );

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
    const fetchHeadTimestamp = vi
      .fn<NonNullable<ExportDeps["fetchHeadTimestamp"]>>()
      .mockResolvedValue("2027-01-05T00:00:00Z");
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
      { fetchHeadTimestamp, fetchOperationPage, fetchTransferPage, fetchRelatedTransfers }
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
    const calls = historyDeps([]);
    calls.fetchOperationPage.mockImplementationOnce(async () => {
      controller.abort();
      return Promise.resolve(page([transaction({ id: 60 })], true));
    });

    await expect(
      streamOperations({ addresses: [ME], network: MAINNET, signal: controller.signal }, calls)
    ).rejects.toThrow(expect.objectContaining({ name: "AbortError" }));

    expect(calls.fetchOperationPage).toHaveBeenCalledTimes(1);
    expect(calls.fetchTransferPage).not.toHaveBeenCalled();
  });
});

describe("fetchExportRecords", () => {
  it("reports fees once, on the operation's own row, and only when the wallet paid them", async () => {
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
        contract: KUSD_TOKEN,
        amount: "3000000000000000000",
        from: { address: DEX },
        to: { address: ME },
      }),
    ];

    const records = await exportRows([swap, received, sent], legs);

    expect(ledger(records)).toEqual([
      ["transaction", "out", "1.5", "XTZ", "0.06565", "0.0004", "0.06525", ALICE],
      ["transaction", "in", "1.5", "XTZ", "0", "0", "0", ALICE],
      ["contract_call", "fee_only", "0", "XTZ", "0.0004", "0.0004", "0", DEX],
      ["token_transfer", "out", "2.5", "USDt", "0", "0", "0", DEX],
      ["token_transfer", "in", "3", "kUSD", "0", "0", "0", DEX],
    ]);
    expect(records.map(({ sourceOrder, operationId }) => [sourceOrder, operationId])).toEqual([
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 3],
      [2, 3],
    ]);
    expect(records[3]).toMatchObject({
      hash: "op3",
      assetContract: USD_TOKEN,
      tokenId: "0",
      amountUnit: "asset",
    });
  });

  it("leaves out movements between two other parties and charges their storage to the signer", async () => {
    const [bought, nftMove, ...payouts] = purchase(1000);
    // Somebody else's purchase that pays the wallet a royalty.
    const royalty = transaction({
      id: 2000,
      hash: "ooRoyalty",
      counter: 5,
      level: 16190000,
      timestamp: "2026-12-11T05:00:00Z",
      initiator: { address: SOMEONE },
      sender: { address: MARKET },
      target: { address: ME },
      amount: 2_500_000,
      bakerFee: 0,
    });
    if (bought === undefined || nftMove === undefined) {
      throw new Error("Expected the purchase fixture to have its first two operations.");
    }

    const records = await exportRows(
      [royalty, ...payouts.toReversed(), nftMove, bought],
      [nftTransfer(3000, nftMove.id)]
    );

    expect(ledger(records)).toEqual([
      ["transaction", "out", "25", "XTZ", "0.018591", "0.001841", "0.01675", MARKET],
      ["token_transfer", "in", "1", "OBJKTCOM", "0", "0", "0", SELLER],
      ["transaction", "in", "2.5", "XTZ", "0", "0", "0", MARKET],
    ]);
    expect(records.map(({ operationId, hash }) => [operationId, hash])).toEqual([
      [1000, PURCHASE_HASH],
      [1000, PURCHASE_HASH],
      [null, "ooRoyalty"],
    ]);
  });

  it("keeps the storage of an internal operation whose signed operation is not in the export", async () => {
    const [, nftMove] = purchase(1000);
    if (nftMove === undefined) {
      throw new Error("Expected the purchase fixture to have an internal operation.");
    }

    const records = await exportRows([nftMove]);

    expect(ledger(records)).toEqual([
      ["contract_call", "fee_only", "0", "XTZ", "0.01675", "0", "0.01675", NFT_CONTRACT],
    ]);
    expect(records[0]?.operationId).toBeNull();
  });

  it("charges only the baker fee for operations that did not apply", async () => {
    // Shaped after onnMJ1t4boMEhsgCAoMNsxuWuMup9x4x9SAAQnJ7XkpHKzAVsDX, where the sender's
    // balance fell by the two baker fees only, although TzKT reports an allocation fee.
    const hash = "onnMJ1t4boMEhsgCAoMNsxuWuMup9x4x9SAAQnJ7XkpHKzAVsDX";
    const records = await exportRows([
      transaction({
        id: 3124151141269504,
        hash,
        counter: 8487630,
        status: "backtracked",
        amount: 63_897_039,
        bakerFee: 1350,
        storageFee: 0,
        allocationFee: 64250,
      }),
      reveal({
        id: 3124151140220928,
        hash,
        counter: 8487629,
        status: "backtracked",
        bakerFee: 334,
        timestamp: "2026-03-01T10:00:00Z",
        level: 100,
      }),
    ]);

    expect(
      records.map(({ kind, amount, feeXtz, storageFeeXtz }) => [
        kind,
        amount,
        feeXtz,
        storageFeeXtz,
      ])
    ).toEqual([
      ["reveal", "0", "0.000334", "0"],
      ["transaction", "0", "0.00135", "0"],
    ]);
  });

  it("exports the starting balance of an applied origination as money leaving the account", async () => {
    const records = await exportRows([
      // Shaped after onpg98tz6UTx4jTzY393su5gv8NRysa4dQZ586k3K5ix48qYSmQ.
      origination({ id: 3070649351274496 }),
      origination({
        id: 3070649351274497,
        status: "failed",
        contractBalance: 500_000,
        storageFee: 0,
        allocationFee: 0,
        timestamp: "2026-11-15T20:31:07Z",
      }),
    ]);

    expect(ledger(records)).toEqual([
      [
        "origination",
        "out",
        "1",
        "XTZ",
        "0.08664",
        "0.00039",
        "0.08625",
        "KT1QgsqRBXtpBUbtB4er3k7pwxTuSACb62iP",
      ],
      [
        "origination",
        "fee_only",
        "0",
        "XTZ",
        "0.00039",
        "0.00039",
        "0",
        "KT1QgsqRBXtpBUbtB4er3k7pwxTuSACb62iP",
      ],
    ]);
  });

  it("scales token amounts only by usable decimals and marks every other amount as base units", async () => {
    const incoming = { from: { address: ALICE }, to: { address: ME } };
    // Shaped after a QuipuSwap kDAO transfer: an FA1.2 token whose metadata TzKT has not resolved.
    const noMetadata: RawTzktTokenTransfer = {
      ...transfer({ id: 1, amount: "5216", ...incoming }),
      token: {
        id: 63216027697153,
        contract: { alias: "QuipuSwap kDAO", address: NO_METADATA_TOKEN },
        tokenId: "0",
        standard: "fa1.2",
        totalSupply: "47790124108",
      },
    };
    const cases: RawTzktTokenTransfer[] = [
      noMetadata,
      transfer({ id: 2, decimals: "-2", amount: "5", ...incoming }),
      transfer({ id: 3, decimals: "1000000000", amount: "5", ...incoming }),
      transfer({ id: 4, decimals: "37", amount: "5", ...incoming }),
      transfer({ id: 5, decimals: "2.5", amount: "5", ...incoming }),
      transfer({ id: 6, decimals: "36", amount: "5", ...incoming }),
      transfer({ id: 7, decimals: "6", amount: "5000000", ...incoming }),
      transfer({ id: 8, decimals: "0", amount: "5", ...incoming }),
    ];

    const records = await exportRows([], [], cases);

    expect(records.map(({ amount, amountUnit }) => [amount, amountUnit])).toEqual([
      ["5216", "base_units"],
      ["5", "base_units"],
      ["5", "base_units"],
      ["5", "base_units"],
      ["5", "base_units"],
      [`0.${"0".repeat(35)}5`, "asset"],
      ["5", "asset"],
      ["5", "asset"],
    ]);

    const unresolved = records.slice(0, 1);
    expect(unresolved.map(({ assetSymbol }) => assetSymbol)).toEqual([NO_METADATA_TOKEN]);
    const standard = lines(serializeExportRecords(records, "csv_standard", meta).content);
    expect(standard[0]?.split(",")).toContain("amountUnit");
    expect(standard[1]).toContain(",5216,base_units,");
    const parsed: unknown = JSON.parse(serializeExportRecords(records, "json", meta).content);
    expect(parsed).toHaveProperty(["records", 0, "amountUnit"], "base_units");
    const printed = serializeExportRecords(records, "pdf_print", meta).content;
    expect(printed).toContain("5216 (base units)");
    expect(printed).toContain("decimals are unknown");
    expect(lines(serializeExportRecords(unresolved, "csv_koinly", meta).content)[1]).toBe(
      `2026-03-01 10:00:00,,,5216.0,UNSCALED:${NO_METADATA_TOKEN}:0,,,,,,` +
        `token_transfer ${ALICE} (amount in the token's base units: its decimals are unknown),`
    );
    expect(lines(serializeExportRecords(unresolved, "csv_cointracker", meta).content)[1]).toBe(
      `03/01/2026 10:00:00,5216,UNSCALED:${NO_METADATA_TOKEN}:0,,,,,`
    );
  });

  it("uses only text from token metadata as symbol and name", async () => {
    const weird = transfer({ id: 1, from: { address: ALICE }, to: { address: ME } });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- TzKT passes contract metadata through unchecked
    const metadata = {
      symbol: { en: "X" },
      name: 7,
      decimals: "6",
    } as unknown as RawTzktTokenMetadata;
    const named = transfer({ id: 2, from: { address: ALICE }, to: { address: ME } });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- TzKT passes contract metadata through unchecked
    const nameOnly = {
      symbol: 12,
      name: "Good token",
      decimals: "6",
    } as unknown as RawTzktTokenMetadata;

    const records = await exportRows(
      [],
      [],
      [
        { ...weird, token: { ...weird.token, metadata } },
        { ...named, token: { ...named.token, metadata: nameOnly } },
      ]
    );

    expect(records.map(({ assetSymbol }) => assetSymbol)).toEqual([USD_TOKEN, "Good token"]);
    for (const format of ["csv_standard", "csv_koinly", "csv_cointracker", "json"] as const) {
      expect(serializeExportRecords(records, format, meta).content).not.toContain("[object");
    }
    expect(() => serializeExportRecords(records, "pdf_print", meta)).not.toThrow();
  });

  it("orders rows that share a timestamp by code units, the same way on every machine", async () => {
    const same = { timestamp: "2026-03-01T10:00:00Z", level: 100 };
    const first = await exportRows([
      transaction({ id: 9, hash: "opa", ...same }),
      transaction({ id: 7, hash: "opB", ...same }),
      transaction({ id: 8, hash: "opB", ...same }),
    ]);
    const second = await exportRows([
      transaction({ id: 8, hash: "opB", ...same }),
      transaction({ id: 9, hash: "opa", ...same }),
      transaction({ id: 7, hash: "opB", ...same }),
    ]);

    // "B" (U+0042) comes before "a" (U+0061), which a locale-aware comparison would reverse.
    expect(first.map(({ sourceId }) => sourceId)).toEqual([7, 8, 9]);
    expect(second).toEqual(first);
  });

  it("shows reveals, failed operations, own transfers and standalone token transfers for what they are", async () => {
    const records = await exportRows(
      [
        reveal({ id: 1 }),
        transaction({ id: 2, status: "failed", timestamp: "2026-03-02T10:00:00Z" }),
        transaction({ id: 3, target: { address: MY_OTHER }, timestamp: "2026-03-03T10:00:00Z" }),
      ],
      [],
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

  it("ends both streams at the indexer's latest block when no end is given", async () => {
    const calls = historyDeps([]);

    await fetchExportRecords({ addresses: [ME], network: MAINNET }, calls);

    expect(calls.fetchHeadTimestamp).toHaveBeenCalledWith(MAINNET, undefined);
    expect(calls.fetchOperationPage).toHaveBeenCalledWith(
      [ME],
      MAINNET,
      expect.objectContaining({ toTimestamp: HEAD })
    );
    expect(calls.fetchTransferPage).toHaveBeenCalledWith(
      [ME],
      MAINNET,
      expect.objectContaining({ toTimestamp: HEAD })
    );
  });

  it.each([
    ["2026-12-31T23:59:59Z", HEAD],
    ["2026-06-30T23:59:59Z", "2026-06-30T23:59:59Z"],
  ])("ends both streams at the earlier of %s and the latest block", async (requested, expected) => {
    const calls = historyDeps([]);

    await fetchExportRecords({ addresses: [ME], network: MAINNET, toTimestamp: requested }, calls);

    for (const fetchPage of [calls.fetchOperationPage, calls.fetchTransferPage]) {
      expect(fetchPage).toHaveBeenCalledWith(
        [ME],
        MAINNET,
        expect.objectContaining({ toTimestamp: expected })
      );
    }
  });
});

const urlOf = (input: RequestInfo | URL): URL =>
  new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

type Listed = { id: number; timestamp: string };

// What a TzKT list endpoint returns: newest first, before the cursor, up to the end time.
const listed = <T extends Listed>(rows: readonly T[], params: URLSearchParams): T[] => {
  const cursor = params.get("offset.cr");
  const before = cursor === null ? Number.POSITIVE_INFINITY : Number(cursor);
  const until = params.get("timestamp.le");
  return rows
    .filter(row => row.id < before && (until === null || row.timestamp <= until))
    .toSorted((a, b) => b.id - a.id)
    .slice(0, Number(params.get("limit") ?? 100));
};

// A stand-in for the TzKT HTTP API holding one account's transactions and token transfers.
const fakeTzkt =
  (transactions: readonly TransactionOperation[], transfers: readonly RawTzktTokenTransfer[]) =>
  async (input: RequestInfo | URL): Promise<Response> => {
    await Promise.resolve();
    const { pathname, searchParams } = urlOf(input);
    if (pathname === "/v1/head") {
      return Response.json({ chain: "mainnet", level: 16192465, timestamp: HEAD, synced: true });
    }
    if (pathname === "/v1/operations/transactions") {
      return Response.json(listed(transactions, searchParams));
    }
    if (pathname.startsWith("/v1/operations/")) {
      return Response.json([]);
    }
    if (pathname === "/v1/tokens/transfers") {
      const ids = searchParams.get("transactionId.in");
      return Response.json(
        ids === null
          ? listed(transfers, searchParams)
          : transfers.filter(row => ids.split(",").includes(String(row.transactionId)))
      );
    }
    return Response.json({ message: "Not found" }, { status: 404 });
  };

describe("fetchExportRecords against the TzKT HTTP API", () => {
  it("joins an operation split across two pages and leaves out what lands after the export starts", async () => {
    // 996 newer operations fill the first page with the purchase's last four rows, so its
    // signed operation is on the second page while the internal operation with storage is not.
    const fillers = Array.from({ length: 996 }, (_, index) =>
      transaction({
        id: 6000 + index,
        hash: `ooFiller${index}`,
        level: 16190000,
        timestamp: "2026-12-11T05:00:00Z",
        sender: { address: ALICE },
        target: { address: ME },
        amount: 1_000_000,
      })
    );
    const late = transaction({
      id: 9000,
      hash: "ooLate",
      level: 16192500,
      timestamp: "2026-12-11T09:45:00Z",
      target: { address: DEX },
      amount: 0,
      parameter: { entrypoint: "swap" },
    });
    const lateTransfer = transfer({ id: 99999, transactionId: 9000, timestamp: late.timestamp });
    const request = vi
      .spyOn(global, "fetch")
      .mockImplementation(
        fakeTzkt([...purchase(5000), ...fillers, late], [nftTransfer(3000, 5001), lateTransfer])
      );

    const records = await fetchExportRecords({ addresses: [ME], network: MAINNET });

    const urls = request.mock.calls.map(([input]) => urlOf(input));
    const transactionPages = urls.filter(url => url.pathname === "/v1/operations/transactions");
    expect(transactionPages.map(url => url.searchParams.get("offset.cr"))).toEqual([null, "5001"]);
    const pages = urls.filter(
      url =>
        (url.pathname.startsWith("/v1/operations/") || url.pathname === "/v1/tokens/transfers") &&
        !url.searchParams.has("transactionId.in")
    );
    for (const url of pages) {
      expect(url.searchParams.get("timestamp.le")).toBe(HEAD);
    }

    expect(records).toHaveLength(996 + 2);
    expect(records.filter(row => row.hash === "ooLate" || row.sourceId === 99999)).toEqual([]);
    expect(ledger(records.filter(row => row.hash === PURCHASE_HASH))).toEqual([
      ["transaction", "out", "25", "XTZ", "0.018591", "0.001841", "0.01675", MARKET],
      ["token_transfer", "in", "1", "OBJKTCOM", "0", "0", "0", SELLER],
    ]);
  });
});

describe("serializeExportRecords", () => {
  const swapRows = [
    record({
      hash: "op3",
      operationId: 3,
      sourceId: 3,
      kind: "contract_call",
      direction: "fee_only",
      amount: "0",
      counterparty: DEX,
    }),
    record({
      hash: "op3",
      operationId: 3,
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
      operationId: 3,
      sourceId: 702,
      sourceOrder: 2,
      kind: "token_transfer",
      direction: "in",
      assetSymbol: "kUSD",
      assetContract: KUSD_TOKEN,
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
      operationId: 2,
      sourceId: 2,
      direction: "in",
      amount: "4",
      feeXtz: "0",
      timestamp: "2026-03-02T15:04:05Z",
    }),
    ...swapRows,
    record({
      hash: "op4",
      operationId: 4,
      sourceId: 4,
      kind: "delegation",
      direction: "fee_only",
      amount: "0",
      feeXtz: "0.0003",
    }),
    record({
      hash: "op5",
      operationId: 5,
      sourceId: 5,
      kind: "stake",
      direction: "self",
      amount: "10",
      feeXtz: "0",
    }),
    // Tez moved to another account in the same export.
    record({
      hash: "op6",
      operationId: 6,
      sourceId: 6,
      direction: "self",
      amount: "2",
      counterparty: MY_OTHER,
      timestamp: "2026-03-05T10:00:00Z",
    }),
  ];

  it("writes Koinly's universal template: its column names, a date without a zone and a decimal point in every amount", () => {
    const artifact = serializeExportRecords(rows, "csv_koinly", meta);

    expect(artifact).toMatchObject({
      filename: "maroni-activity-mainnet-2026-12-11-koinly.csv",
      mimeType: "text/csv",
      recordCount: rows.length,
    });
    expect(lines(artifact.content)).toEqual([
      "Date,Sent Amount,Sent Currency,Received Amount,Received Currency,Fee Amount,Fee Currency,Net Worth Amount,Net Worth Currency,Tag,Description,TxHash",
      // Outgoing, with the fee of the operation.
      `2026-03-01 10:00:00,1.5,XTZ,,,0.0004,XTZ,,,,transaction ${ALICE},op1`,
      // Incoming.
      `2026-03-02 15:04:05,,,4.0,XTZ,,,,,,transaction ${ALICE},op2`,
      // The swap is one trade: what went out, what came in, and the fee of the call.
      `2026-03-01 10:00:00,2.5,USDt,3.0,kUSD,0.0004,XTZ,,,,token_transfer ${DEX},op3`,
      // Fee only: sent tez tagged as a cost.
      `2026-03-01 10:00:00,0.0003,XTZ,,,,,,,cost,delegation ${ALICE},op4`,
      // A move between exported accounts leaves only its fee.
      `2026-03-05 10:00:00,0.0004,XTZ,,,,,,,cost,transaction ${MY_OTHER},op6`,
    ]);
  });

  it("writes CoinTracker's template: received before sent, and network fees tagged as such", () => {
    const artifact = serializeExportRecords(rows, "csv_cointracker", meta);

    expect(artifact.filename).toBe("maroni-activity-mainnet-2026-12-11-cointracker.csv");
    expect(lines(artifact.content)).toEqual([
      "Date,Received Quantity,Received Currency,Sent Quantity,Sent Currency,Fee Amount,Fee Currency,Tag",
      // Outgoing, with the fee of the operation.
      "03/01/2026 10:00:00,,,1.5,XTZ,0.0004,XTZ,",
      // Incoming.
      "03/02/2026 15:04:05,4,XTZ,,,,,",
      // The swap is one trade, untagged as CoinTracker asks.
      "03/01/2026 10:00:00,3,kUSD,2.5,USDt,0.0004,XTZ,",
      // Fee only.
      "03/01/2026 10:00:00,,,0.0003,XTZ,,,FEE/BLOCKCHAIN_FEE",
      // A move between exported accounts leaves only its fee.
      "03/05/2026 10:00:00,,,0.0004,XTZ,,,FEE/BLOCKCHAIN_FEE",
    ]);
  });

  it("starts the standard CSV with a byte order mark, and no other format", () => {
    const standard = serializeExportRecords(rows, "csv_standard", meta).content;

    const bytes = new TextEncoder().encode(standard);
    expect(Array.from(bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes.subarray(3))).toMatch(/^timestamp,level,hash,/);
    for (const format of ["csv_koinly", "csv_cointracker", "json", "pdf_print"] as const) {
      const content = serializeExportRecords(rows, format, meta).content;
      expect(content.codePointAt(0)).not.toBe(BOM.codePointAt(0));
    }
    expect(serializeExportRecords(rows, "csv_koinly", meta).content).toMatch(/^Date,Sent Amount,/);
    expect(serializeExportRecords(rows, "csv_cointracker", meta).content).toMatch(
      /^Date,Received Quantity,/
    );
  });

  it("pairs only movements of one operation with the called contract, and names tokens unambiguously", async () => {
    const batchTime = { level: 200, timestamp: "2026-04-01T12:00:00Z" };
    const batch = { ...batchTime, hash: "opBatch" };
    const swapTime = { level: 210, timestamp: "2026-04-02T12:00:00Z" };
    const swap = { ...swapTime, hash: "opSwap", counter: 20 };
    const incoming = { from: { address: ALICE }, to: { address: ME } };
    const records = await exportRows(
      [
        // One batch: 10 tez to Alice, and an NFT claimed from a contract.
        transaction({ id: 300, ...batch, counter: 10, amount: 10_000_000, bakerFee: 500 }),
        transaction({
          id: 301,
          ...batch,
          counter: 11,
          target: { address: CLAIM },
          amount: 0,
          bakerFee: 700,
          parameter: { entrypoint: "claim" },
        }),
        transaction({
          id: 302,
          ...batch,
          counter: 11,
          initiator: { address: ME },
          sender: { address: CLAIM },
          target: { address: NFT_CONTRACT },
          amount: 0,
          bakerFee: 0,
          storageFee: 20000,
          parameter: { entrypoint: "mint" },
        }),
        // A swap through an exchange contract.
        transaction({
          id: 400,
          ...swap,
          target: { address: DEX },
          amount: 0,
          bakerFee: 1000,
          parameter: { entrypoint: "swap" },
        }),
        transaction({
          id: 401,
          ...swap,
          initiator: { address: ME },
          sender: { address: DEX },
          target: { address: USD_TOKEN },
          amount: 0,
          bakerFee: 0,
          parameter: { entrypoint: "transfer" },
        }),
        transaction({
          id: 402,
          ...swap,
          initiator: { address: ME },
          sender: { address: DEX },
          target: { address: KUSD_TOKEN },
          amount: 0,
          bakerFee: 0,
          parameter: { entrypoint: "transfer" },
        }),
      ],
      [
        transfer({
          id: 900,
          transactionId: 302,
          ...batchTime,
          contract: NFT_CONTRACT,
          symbol: "OBJKTCOM",
          decimals: "0",
          amount: "1",
          from: null,
          to: { address: ME },
        }),
        transfer({ id: 910, transactionId: 401, ...swapTime }),
        transfer({
          id: 911,
          transactionId: 402,
          ...swapTime,
          contract: KUSD_TOKEN,
          symbol: "kUSD",
          decimals: "18",
          amount: "3000000000000000000",
          from: { address: DEX },
          to: { address: ME },
        }),
      ],
      [
        transfer({
          id: 920,
          contract: FAKE_XTZ,
          symbol: "XTZ",
          amount: "5000000",
          timestamp: "2026-04-03T12:00:00Z",
          ...incoming,
        }),
        transfer({
          id: 921,
          contract: FAKE_USDC,
          symbol: "USDC",
          amount: "5000000",
          timestamp: "2026-04-04T12:00:00Z",
          ...incoming,
        }),
      ]
    );

    expect(records.find(row => row.sourceId === 920)?.assetSymbol).toBe(`${FAKE_XTZ}:0`);
    expect(lines(serializeExportRecords(records, "csv_koinly", meta).content).slice(1)).toEqual([
      `2026-04-01 12:00:00,10.0,XTZ,,,0.0005,XTZ,,,,transaction ${ALICE},opBatch`,
      `2026-04-01 12:00:00,0.0207,XTZ,,,,,,,cost,contract_call ${CLAIM},opBatch`,
      `2026-04-01 12:00:00,,,1.0,${NFT_CONTRACT}:0,,,,,,token_transfer,opBatch`,
      `2026-04-02 12:00:00,2.5,USDt,3.0,kUSD,0.001,XTZ,,,,token_transfer ${DEX},opSwap`,
      `2026-04-03 12:00:00,,,5.0,${FAKE_XTZ}:0,,,,,,token_transfer ${ALICE},`,
      `2026-04-04 12:00:00,,,5.0,${FAKE_USDC}:0,,,,,,token_transfer ${ALICE},`,
    ]);
    expect(
      lines(serializeExportRecords(records, "csv_cointracker", meta).content).slice(1)
    ).toEqual([
      "04/01/2026 12:00:00,,,10,XTZ,0.0005,XTZ,",
      "04/01/2026 12:00:00,,,0.0207,XTZ,,,FEE/BLOCKCHAIN_FEE",
      `04/01/2026 12:00:00,1,${NFT_CONTRACT}:0,,,,,`,
      "04/02/2026 12:00:00,3,kUSD,2.5,USDt,0.001,XTZ,",
      `04/03/2026 12:00:00,5,${FAKE_XTZ}:0,,,,,`,
      `04/04/2026 12:00:00,5,${FAKE_USDC}:0,,,,,`,
    ]);
  });

  it("keeps an NFT bought on a marketplace apart from the tez paid, since the seller sent it", async () => {
    const operations = purchase(1000);
    const records = await exportRows(operations.toReversed(), [nftTransfer(3000, 1001)]);

    expect(lines(serializeExportRecords(records, "csv_koinly", meta).content).slice(1)).toEqual([
      `2026-12-11 04:01:46,25.0,XTZ,,,0.018591,XTZ,,,,transaction ${MARKET},${PURCHASE_HASH}`,
      `2026-12-11 04:01:46,,,1.0,${NFT_CONTRACT}:3,,,,,,token_transfer ${SELLER},${PURCHASE_HASH}`,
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
      `${BOM}timestamp,level,hash,operationId,sourceId,sourceOrder,kind,direction,assetSymbol,assetContract,tokenId,amount,amountUnit,feeXtz,bakerFeeXtz,storageFeeXtz,counterparty,status,network`
    );
    expect(row).toBe(
      `2026-03-01T10:00:00Z,100,'@SUM(A1),1,1,0,'-1+cmd,out,"'=HYPERLINK(""https://example.test"",""x"")",,,-2.5,asset,0.0004,0.0004,0,' =1+1,applied,mainnet`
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

  it("writes JSON with a schema version, what is not included and the rows as they are", () => {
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
      notIncluded: artifact.notIncluded,
      records: rows,
    });
    expect(artifact.notIncluded).toContain("Ticket transfers.");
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

  it("lists what the export does not include on the printable page", () => {
    const { content, notIncluded } = serializeExportRecords([record()], "pdf_print", meta);

    expect(content).toContain(
      `<h2>Not included</h2>\n<ul>${notIncluded.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    );
    expect(content).not.toContain("(base units)");
  });
});

const caveatKinds = (records: readonly ExportRecord[], format: ExportFormat) =>
  serializeExportRecords(records, format, meta).caveats.map(({ kind }) => kind);

describe("what an export tells its caller besides the file", () => {
  const ALL_FORMATS = [
    "csv_standard",
    "csv_koinly",
    "csv_cointracker",
    "json",
    "pdf_print",
  ] as const;
  const inBaseUnits = record({
    kind: "token_transfer",
    direction: "in",
    assetSymbol: NO_METADATA_TOKEN,
    assetContract: NO_METADATA_TOKEN,
    tokenId: "0",
    amount: "5216",
    amountUnit: "base_units",
    feeXtz: "0",
    operationId: null,
  });

  it("states the same list of what no export includes as the JSON and the printable page", () => {
    const { notIncluded } = serializeExportRecords([], "csv_standard", meta);
    const parsed: unknown = JSON.parse(serializeExportRecords([], "json", meta).content);
    const printed = serializeExportRecords([], "pdf_print", meta).content;

    expect(notIncluded.length).toBeGreaterThan(0);
    expect(parsed).toHaveProperty("notIncluded", notIncluded);
    expect(printed).toContain(
      `<ul>${notIncluded.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    );
    for (const format of ALL_FORMATS) {
      expect(serializeExportRecords([record()], format, meta).notIncluded).toEqual(notIncluded);
    }
  });

  it("states only that times are in UTC when nothing else applies", () => {
    for (const format of ["csv_standard", "json", "pdf_print"] as const) {
      expect(serializeExportRecords([record()], format, meta).caveats).toEqual([
        { kind: "utc", text: "Times in the file are in UTC." },
      ]);
    }
  });

  it("states what the tax layouts merge, drop or reduce to fees, for them only", () => {
    for (const format of ["csv_koinly", "csv_cointracker"] as const) {
      const { caveats } = serializeExportRecords([record()], format, meta);
      expect(caveats.map(({ kind }) => kind)).toEqual(["tax_layout", "utc"]);
      expect(caveats[0]?.text).toContain(
        "A swap is one line when you sent one asset to the contract you called and got one " +
          "back from it. Other swaps and purchases have a line for each asset."
      );
    }
  });

  it("tells when a CoinTracker file has more rows than CoinTracker imports from one file", () => {
    expect(cointrackerLimitCaveat(COINTRACKER_MAX_ROWS)).toBeNull();
    expect(cointrackerLimitCaveat(COINTRACKER_MAX_ROWS + 1)).toEqual({
      kind: "file_limit",
      text: "CoinTracker accepts at most 40,000 rows per file; this file has 40,001. Split it by time frame.",
    });
  });

  it("tells when a Koinly file is larger than Koinly imports", () => {
    expect(koinlyLimitCaveat(KOINLY_MAX_BYTES)).toBeNull();
    // Rounded up, so that it does not read as the limit itself.
    expect(koinlyLimitCaveat(KOINLY_MAX_BYTES + 1)).toEqual({
      kind: "file_limit",
      text: "Koinly accepts files of at most 10 MB; this file is 10.1 MB. Split it by time frame.",
    });
    expect(koinlyLimitCaveat(11_050_000)?.text).toBe(
      "Koinly accepts files of at most 10 MB; this file is 11.1 MB. Split it by time frame."
    );
  });

  // Each row moves tez once, so it is one line in a tax layout.
  const outgoing = (count: number, fields: Partial<ExportRecord> = {}) =>
    Array.from({ length: count }, (_, index) =>
      record({ operationId: index + 1, sourceId: index + 1, ...fields })
    );

  it("checks a CoinTracker file by the rows it writes and states the limit with the file", () => {
    const limits: FileLimits = { cointrackerRows: 2, koinlyBytes: KOINLY_MAX_BYTES };
    // A move between the exported accounts without a fee writes no row.
    const records = [
      ...outgoing(3),
      record({ operationId: 9, sourceId: 9, direction: "self", feeXtz: "0" }),
    ];

    const { caveats, content } = serializeWithLimits(records, "csv_cointracker", meta, limits);

    expect(lines(content)).toHaveLength(1 + 3);
    expect(caveats.map(({ kind }) => kind)).toEqual(["file_limit", "tax_layout", "utc"]);
    expect(caveats[0]).toEqual(cointrackerLimitCaveat(3, 2));
    // The other layouts have no such limit.
    expect(
      serializeWithLimits(records, "csv_standard", meta, limits).caveats.map(({ kind }) => kind)
    ).toEqual(["utc"]);
  });

  it("checks a Koinly file by its size in UTF-8 and states the limit with the file", () => {
    // A name outside ASCII makes the file longer in bytes than in characters.
    const records = outgoing(3, { counterparty: "Zoë" });
    const { content } = serializeExportRecords(records, "csv_koinly", meta);
    const bytes = new TextEncoder().encode(content).length;
    expect(bytes).toBeGreaterThan(content.length);
    const limitedTo = (koinlyBytes: number) =>
      serializeWithLimits(records, "csv_koinly", meta, {
        cointrackerRows: COINTRACKER_MAX_ROWS,
        koinlyBytes,
      }).caveats;

    expect(limitedTo(bytes).map(({ kind }) => kind)).toEqual(["tax_layout", "utc"]);
    expect(limitedTo(bytes - 1)[0]).toEqual(koinlyLimitCaveat(bytes, bytes - 1));
  });

  it("states that some amounts are in base units and how each format marks them", () => {
    const records = [record(), inBaseUnits];
    const marks = {
      csv_standard: ["Their amountUnit column says base_units.", ",5216,base_units,"],
      csv_koinly: ["Their currency is UNSCALED: followed by", `UNSCALED:${NO_METADATA_TOKEN}:0`],
      csv_cointracker: [
        "Their currency is UNSCALED: followed by",
        `UNSCALED:${NO_METADATA_TOKEN}:0`,
      ],
      json: ["Their amountUnit is base_units.", '"amountUnit": "base_units"'],
      pdf_print: ["Amounts marked (base units)", "5216 (base units)"],
    } as const satisfies Record<ExportFormat, readonly [string, string]>;

    for (const format of ALL_FORMATS) {
      const { caveats, content } = serializeExportRecords(records, format, meta);
      const [mark, marked] = marks[format];
      expect(caveats[0]?.kind).toBe("base_units");
      expect(caveats[0]?.text).toContain("decimals are unknown");
      expect(caveats[0]?.text).toContain(mark);
      expect(content).toContain(marked);
      expect(caveats.at(-1)?.kind).toBe("utc");
    }
    const { caveats, content } = serializeExportRecords(records, "pdf_print", meta);
    expect(content).toContain(`<p>${escapeHtml(caveats[0]?.text ?? "")}</p>`);
  });

  it("leaves the base units out of a tax layout that writes no such amount", () => {
    // A move between the exported accounts appears in a tax layout only through its fee.
    const records = [record(), { ...inBaseUnits, direction: "self" as const }];

    expect(caveatKinds(records, "csv_standard")).toEqual(["base_units", "utc"]);
    expect(caveatKinds(records, "csv_koinly")).toEqual(["tax_layout", "utc"]);
    expect(caveatKinds(records, "csv_cointracker")).toEqual(["tax_layout", "utc"]);
    expect(serializeExportRecords(records, "csv_koinly", meta).content).not.toContain("UNSCALED");
  });
});

describe("exportAccountHistory", () => {
  it("fetches, normalizes and renders in one call", async () => {
    const artifact = await exportAccountHistory(
      { addresses: [ME], network: MAINNET, format: "csv_standard" },
      historyDeps([transaction({ id: 1 })])
    );

    expect(artifact.recordCount).toBe(1);
    expect(artifact.filename).toMatch(/^maroni-activity-mainnet-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(lines(artifact.content)[1]).toContain(
      `op1,1,1,0,transaction,out,XTZ,,,1.5,asset,0.0004`
    );
  });

  it("refuses a network without an indexer before making any request", async () => {
    const calls = historyDeps([]);
    const [etherlink] = EtherlinkMichelsonNetworks;
    if (etherlink === undefined) {
      throw new Error("Expected an Etherlink Michelson network to test with.");
    }

    await expect(
      fetchExportRecords({ addresses: [ME], network: etherlink }, calls)
    ).rejects.toThrow("Activity export is not available on this network.");

    expect(calls.fetchHeadTimestamp).not.toHaveBeenCalled();
    expect(calls.fetchOperationPage).not.toHaveBeenCalled();
    expect(calls.fetchTransferPage).not.toHaveBeenCalled();
    expect(calls.fetchRelatedTransfers).not.toHaveBeenCalled();
  });
});

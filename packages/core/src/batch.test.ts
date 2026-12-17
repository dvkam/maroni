import { type OperationContentsAndResult } from "@taquito/rpc";
import { TezosOperationError, TezosToolkit } from "@taquito/taquito";
import {
  GHOSTNET,
  isAccountRevealed,
  makeToolkit,
  mockContractAddress,
  mockImplicitAddress,
} from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { makeAccountOperations } from "./AccountOperations";
import { parseBatchCsvRows } from "./batchCsv";
import { dryRunBatchWithLocator } from "./batchDryRun";
import { estimate } from "./estimate";
import {
  mockContractCall,
  mockImplicitAccount,
  mockMultisigAccount,
  mockTezOperation,
} from "./testUtils";
import { type Token } from "./Token";

// The real `estimate` runs against a toolkit whose batch estimate is replaced, and an account
// whose reveal status is set by each test.
vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  makeToolkit: vi.fn(),
  isAccountRevealed: vi.fn(),
}));

const sender = mockImplicitAddress(0);
const recipient = mockImplicitAddress(1);
const contract = mockContractAddress(0);

const fa12: Token = {
  type: "fa1.2",
  contract: contract.pkh,
  tokenId: "0",
  metadata: { decimals: "2" },
};
const withDecimals = (decimals: string): Token => ({ ...fa12, metadata: { decimals } });
const fa2: Token = {
  type: "fa2",
  contract: contract.pkh,
  tokenId: "7",
  metadata: { decimals: "0" },
};

const parse = (rows: string[][], tokens: Token[] = []) =>
  parseBatchCsvRows(rows, {
    sender,
    getToken: (pkh, tokenId) =>
      tokens.find(token => token.contract === pkh && token.tokenId === tokenId),
  });

const throwingLookup = (): Token | undefined => {
  throw new Error("token list unavailable");
};

describe("parseBatchCsvRows", () => {
  it("reads tez, FA1.2 and FA2 transfers, with amounts in whole units", () => {
    const { operations, errors } = parse(
      [
        [recipient.pkh, "1.5"],
        // Spaces around a cell and empty cells at the end are ignored.
        [` ${recipient.pkh} `, "12.34", contract.pkh, "", ""],
        [recipient.pkh, "3", contract.pkh, "7"],
      ],
      [fa12, fa2]
    );

    expect(errors).toEqual([]);
    expect(operations).toEqual([
      { type: "tez", recipient, amount: "1500000" },
      { type: "fa1.2", sender, recipient, contract, tokenId: "0", amount: "1234" },
      { type: "fa2", sender, recipient, contract, tokenId: "7", amount: "3" },
    ]);
  });

  it("keeps an empty cell in the middle in its place instead of shifting the next one into it", () => {
    // Without a contract, the trailing "7" must not be read as the contract address.
    expect(parse([[recipient.pkh, "10", "", "7"]], [fa2])).toEqual({
      operations: [],
      errors: [{ rowNumber: 1, error: "Invalid csv value: contract address" }],
    });
  });

  it("accepts an amount only in plain decimal notation, and no finer than the asset allows", () => {
    const amounts = ["abc", "NaN", "-5", "1e3", "0x10", "Infinity", "", "1.", "0.0000001"];

    const { operations, errors } = parse(amounts.map(amount => [recipient.pkh, amount, "", ""]));

    expect(operations).toEqual([]);
    expect(errors.map(({ error }) => error)).toEqual([
      "Invalid csv value: amount",
      "Invalid csv value: amount",
      "Invalid csv value: amount",
      "Invalid csv value: amount",
      "Invalid csv value: amount",
      "Invalid csv value: amount",
      // An empty amount leaves a row of one cell.
      "Invalid csv format",
      "Invalid csv value: amount",
      "Invalid csv value: amount",
    ]);
    // 12.345 of a token with two decimals does not exist.
    expect(parse([[recipient.pkh, "12.345", contract.pkh]], [fa12]).errors).toEqual([
      { rowNumber: 1, error: "Invalid csv value: amount" },
    ]);
  });

  it("checks every row and reports the unusable ones by their number", () => {
    const { operations, errors } = parse(
      [
        [recipient.pkh, "1"],
        ["not an address", "1"],
        [recipient.pkh, "1", "not a contract"],
        [recipient.pkh, "1", contract.pkh, "-1"],
        [recipient.pkh, "1", contract.pkh, "99"],
        [recipient.pkh, "1", contract.pkh, "7", "extra"],
        [recipient.pkh, "2"],
      ],
      [fa2]
    );

    expect(operations).toHaveLength(2);
    expect(errors).toEqual([
      { rowNumber: 2, error: "Invalid csv value: recipient" },
      { rowNumber: 3, error: "Invalid csv value: contract address" },
      { rowNumber: 4, error: "Invalid csv value: tokenId" },
      { rowNumber: 5, error: `Unknown token ${contract.pkh} 99` },
      { rowNumber: 6, error: "Invalid csv format" },
    ]);
  });

  it("does not move a value into a column left empty before it", () => {
    const { operations, errors } = parse(
      [
        // Not a tez transfer of 10.
        [recipient.pkh, "", "10"],
        // Not a transfer of token 0 of the contract.
        [recipient.pkh, "10", "", contract.pkh],
      ],
      [fa12]
    );

    expect(operations).toEqual([]);
    expect(errors).toEqual([
      { rowNumber: 1, error: "Invalid csv value: amount" },
      { rowNumber: 2, error: "Invalid csv value: contract address" },
    ]);
  });

  it("rejects an address with an entrypoint, as recipient and as contract", () => {
    const { operations, errors } = parse(
      [
        [`${recipient.pkh}%foo`, "1"],
        [`${contract.pkh}%foo`, "1"],
        [`${contract.pkh}%foo`, "1", contract.pkh],
        [recipient.pkh, "1", `${contract.pkh}%foo`],
        [recipient.pkh, "1", `${contract.pkh}%`],
      ],
      [
        fa12,
        { ...fa12, contract: `${contract.pkh}%foo` },
        { ...fa12, contract: `${contract.pkh}%` },
      ]
    );

    expect(operations).toEqual([]);
    expect(errors).toEqual([
      { rowNumber: 1, error: "Invalid csv value: recipient" },
      { rowNumber: 2, error: "Invalid csv value: recipient" },
      { rowNumber: 3, error: "Invalid csv value: recipient" },
      { rowNumber: 4, error: "Invalid csv value: contract address" },
      { rowNumber: 5, error: "Invalid csv value: contract address" },
    ]);
  });

  it("uses a token only if its decimals are a short whole number", () => {
    const unusable = ["1.5", "-1", "abc", "", " 2", "1e2", "100", "1000000"];

    const outcomes = unusable.map(decimals =>
      parse([[recipient.pkh, "1", contract.pkh]], [withDecimals(decimals)])
    );

    expect(outcomes).toEqual(
      unusable.map(() => ({
        operations: [],
        errors: [
          {
            rowNumber: 1,
            error: `Token ${contract.pkh} 0 does not declare a usable number of decimals, so its amount cannot be converted and this row has to be removed`,
          },
        ],
      }))
    );
    expect(parse([[recipient.pkh, "1", contract.pkh]], [withDecimals("18")]).operations).toEqual([
      { type: "fa1.2", sender, recipient, contract, tokenId: "0", amount: "1" + "0".repeat(18) },
    ]);
    for (const metadata of [undefined, {}]) {
      expect(parse([[recipient.pkh, "5", contract.pkh]], [{ ...fa12, metadata }])).toEqual({
        operations: [],
        errors: [
          {
            rowNumber: 1,
            error: `Token ${contract.pkh} 0 does not declare a usable number of decimals, so its amount cannot be converted and this row has to be removed`,
          },
        ],
      });
    }
    expect(parse([[recipient.pkh, "5", contract.pkh]], [withDecimals("0")])).toEqual({
      operations: [{ type: "fa1.2", sender, recipient, contract, tokenId: "0", amount: "5" }],
      errors: [],
    });
  });

  it("keeps NFT quantity normalization when metadata has no decimals", () => {
    const nft: Token = {
      ...fa2,
      type: "nft",
      id: 1,
      metadata: {},
      displayUri: "",
      totalSupply: "1",
    };
    expect(parse([[recipient.pkh, "001.0", contract.pkh, "7"]], [nft])).toEqual({
      operations: [{ type: "fa2", sender, recipient, contract, tokenId: "7", amount: "1" }],
      errors: [],
    });
    expect(
      parse([[recipient.pkh, "1", contract.pkh, "7"]], [{ ...nft, metadata: { decimals: "bad" } }])
        .errors
    ).toEqual([
      {
        rowNumber: 1,
        error: `Token ${contract.pkh} 7 does not declare a usable number of decimals, so its amount cannot be converted and this row has to be removed`,
      },
    ]);
  });

  it("reports anything that throws while a row is read as that row's error", () => {
    const { operations, errors } = parseBatchCsvRows(
      [
        [recipient.pkh, "1"],
        [recipient.pkh, "1", contract.pkh],
        [recipient.pkh, "2"],
      ],
      { sender, getToken: throwingLookup }
    );

    expect(operations).toEqual([
      { type: "tez", recipient, amount: "1000000" },
      { type: "tez", recipient, amount: "2000000" },
    ]);
    expect(errors).toEqual([{ rowNumber: 2, error: "token list unavailable" }]);
  });
});

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a hand-written node result with only the fields that are read
const results = (...operations: unknown[]) => operations as OperationContentsAndResult[];
const withStatus = (status: string) => ({ metadata: { operation_result: { status } } });
const cannotPayStorage = [{ kind: "temporary", id: "proto.alpha.contract.cannot_pay_storage_fee" }];
const rejected = (operationsWithResults: OperationContentsAndResult[]) =>
  new TezosOperationError(
    [{ kind: "temporary", id: "proto.alpha.contract.balance_too_low" }],
    "The batch was rejected",
    operationsWithResults
  );
// What `estimate` throws for an account that is not revealed yet: its own message, with the
// node's answer as the cause.
const notRevealed = (cause: unknown) => {
  const error = new CustomError("Signer address is not revealed on ghostnet.");
  error.cause = cause;
  return error;
};
const toolkitRejecting = (error: unknown) => {
  const toolkit = new TezosToolkit(GHOSTNET.rpcUrl);
  vi.spyOn(toolkit.estimate, "batch").mockRejectedValue(error);
  return toolkit;
};

describe("dryRunBatchWithLocator", () => {
  const owner = mockImplicitAccount(0);
  const batch = makeAccountOperations(
    owner,
    owner,
    [0, 1, 2, 3, 4].map(index => mockTezOperation(index))
  );

  it("returns the estimate of a batch that goes through, after one request", async () => {
    const estimated = { ...batch, network: GHOSTNET, estimates: [] };
    const estimateFn = vi.fn<typeof estimate>().mockResolvedValue(estimated);

    await expect(dryRunBatchWithLocator(batch, GHOSTNET, { estimateFn })).resolves.toEqual({
      ok: true,
      estimated,
    });
    expect(estimateFn).toHaveBeenCalledExactlyOnceWith(batch, GHOSTNET);
  });

  it("names the item that fails, from the same single request", async () => {
    const estimateFn = vi.fn<typeof estimate>().mockRejectedValue(
      rejected(
        results(
          // The reveal Taquito put in front is not one of the user's items.
          withStatus("applied"),
          withStatus("backtracked"),
          withStatus("backtracked"),
          withStatus("backtracked"),
          withStatus("failed"),
          withStatus("skipped")
        )
      )
    );

    const result = await dryRunBatchWithLocator(batch, GHOSTNET, { estimateFn });

    expect(result).toMatchObject({ ok: false, failingIndex: 3 });
    expect(JSON.stringify(result)).toContain("Rejected by chain");
    // The reason to show: a plain sentence, and the node's words kept apart from it.
    expect(result).toMatchObject({
      reason: {
        message: "This account doesn't have enough tez for this amount and the fees.",
        detail: "proto.alpha.contract.balance_too_low",
      },
    });
    expect(estimateFn).toHaveBeenCalledTimes(1);
  });

  it("names the item when the failure is inside a contract it calls", async () => {
    const estimateFn = vi.fn<typeof estimate>().mockRejectedValue(
      rejected(
        results(
          withStatus("backtracked"),
          {
            metadata: {
              operation_result: { status: "backtracked" },
              internal_operation_results: [{ result: { status: "failed" } }],
            },
          },
          withStatus("skipped"),
          withStatus("skipped"),
          withStatus("skipped")
        )
      )
    );

    await expect(dryRunBatchWithLocator(batch, GHOSTNET, { estimateFn })).resolves.toMatchObject({
      ok: false,
      failingIndex: 1,
    });
  });

  it("names the item that cannot pay for its storage, and not the ones before it", async () => {
    const estimateFn = vi
      .fn<typeof estimate>()
      .mockRejectedValue(
        rejected(
          results(
            withStatus("backtracked"),
            { metadata: { operation_result: { status: "backtracked", errors: [] } } },
            { metadata: { operation_result: { status: "backtracked", errors: cannotPayStorage } } },
            withStatus("skipped"),
            withStatus("skipped")
          )
        )
      );

    await expect(dryRunBatchWithLocator(batch, GHOSTNET, { estimateFn })).resolves.toMatchObject({
      ok: false,
      failingIndex: 2,
    });
  });

  it("names the item whose contract call cannot pay for the storage it uses", async () => {
    const estimateFn = vi.fn<typeof estimate>().mockRejectedValue(
      rejected(
        results(
          {
            metadata: {
              operation_result: { status: "backtracked" },
              internal_operation_results: [{ result: { status: "backtracked" } }],
            },
          },
          {
            metadata: {
              operation_result: { status: "backtracked" },
              internal_operation_results: [
                { result: { status: "backtracked", errors: cannotPayStorage } },
              ],
            },
          },
          withStatus("skipped"),
          withStatus("skipped"),
          withStatus("skipped")
        )
      )
    );

    await expect(dryRunBatchWithLocator(batch, GHOSTNET, { estimateFn })).resolves.toMatchObject({
      ok: false,
      failingIndex: 1,
    });
  });

  it("names the failing item of an account that is not revealed yet, after its reveal", async () => {
    const estimateFn = vi
      .fn<typeof estimate>()
      .mockRejectedValue(
        notRevealed(
          rejected(
            results(
              withStatus("backtracked"),
              withStatus("backtracked"),
              withStatus("failed"),
              withStatus("skipped"),
              withStatus("skipped"),
              withStatus("skipped")
            )
          )
        )
      );

    const result = await dryRunBatchWithLocator(batch, GHOSTNET, { estimateFn });

    expect(result).toMatchObject({ ok: false, failingIndex: 1 });
    expect(JSON.stringify(result)).toContain("Rejected by chain");
    expect(JSON.stringify(result)).not.toContain("not revealed");
  });

  it("keeps the reveal message when no item of an unrevealed account is to blame", async () => {
    const estimateFn = vi.fn<typeof estimate>().mockRejectedValue(
      // The reveal itself is what fails.
      notRevealed(
        rejected(
          results(
            withStatus("failed"),
            withStatus("skipped"),
            withStatus("skipped"),
            withStatus("skipped"),
            withStatus("skipped"),
            withStatus("skipped")
          )
        )
      )
    );

    await expect(dryRunBatchWithLocator(batch, GHOSTNET, { estimateFn })).resolves.toEqual({
      ok: false,
      failingIndex: null,
      errorMessage: "Signer address is not revealed on ghostnet.",
      reason: { message: "Signer address is not revealed on ghostnet." },
    });
  });

  it("names the failing item through the real estimate for an account that is not revealed", async () => {
    vi.mocked(isAccountRevealed).mockResolvedValue(false);
    vi.mocked(makeToolkit).mockResolvedValue(
      toolkitRejecting(
        rejected(
          results(
            // The reveal Taquito puts in front of the batch for an unrevealed account.
            withStatus("backtracked"),
            withStatus("backtracked"),
            withStatus("backtracked"),
            withStatus("backtracked"),
            withStatus("failed"),
            withStatus("skipped")
          )
        )
      )
    );

    // Other callers of `estimate` still get its own message.
    await expect(estimate(batch, GHOSTNET)).rejects.toThrow(
      "Signer address is not revealed on ghostnet."
    );
    const result = await dryRunBatchWithLocator(batch, GHOSTNET);

    expect(result).toMatchObject({ ok: false, failingIndex: 3 });
    expect(JSON.stringify(result)).toContain("Rejected by chain");
  });

  it("finds an item a multisig cannot propose without asking the node", async () => {
    const estimateFn = vi.fn<typeof estimate>();
    const proposal = makeAccountOperations(mockMultisigAccount(0), owner, [
      mockTezOperation(1),
      mockContractCall(0),
    ]);

    await expect(dryRunBatchWithLocator(proposal, GHOSTNET, { estimateFn })).resolves.toEqual({
      ok: false,
      failingIndex: 1,
      errorMessage: "contract_call is not supported yet",
      reason: { message: "contract_call is not supported yet" },
    });
    expect(estimateFn).not.toHaveBeenCalled();
  });

  it("blames no item when the network fails or the signer is not revealed", async () => {
    const causes = [
      new Error("Failed to fetch"),
      new CustomError("Signer address is not revealed on ghostnet."),
    ];

    for (const cause of causes) {
      const estimateFn = vi.fn<typeof estimate>().mockRejectedValue(cause);
      const result = await dryRunBatchWithLocator(batch, GHOSTNET, { estimateFn });

      expect(result).toMatchObject({ ok: false, failingIndex: null });
    }
    await expect(
      dryRunBatchWithLocator(batch, GHOSTNET, {
        estimateFn: vi.fn<typeof estimate>().mockRejectedValue(causes[1]),
      })
    ).resolves.toEqual({
      ok: false,
      failingIndex: null,
      errorMessage: "Signer address is not revealed on ghostnet.",
      reason: { message: "Signer address is not revealed on ghostnet." },
    });
  });
});

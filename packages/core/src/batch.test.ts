import { type OperationContentsAndResult } from "@taquito/rpc";
import { TezosOperationError } from "@taquito/taquito";
import { GHOSTNET, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { makeAccountOperations } from "./AccountOperations";
import { parseBatchCsvRows } from "./batchCsv";
import { dryRunBatchWithLocator } from "./batchDryRun";
import { type estimate } from "./estimate";
import {
  mockContractCall,
  mockImplicitAccount,
  mockMultisigAccount,
  mockTezOperation,
} from "./testUtils";
import { type Token } from "./Token";

const sender = mockImplicitAddress(0);
const recipient = mockImplicitAddress(1);
const contract = mockContractAddress(0);

const fa12: Token = {
  type: "fa1.2",
  contract: contract.pkh,
  tokenId: "0",
  metadata: { decimals: "2" },
};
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
});

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a hand-written node result with only the fields that are read
const results = (...operations: unknown[]) => operations as OperationContentsAndResult[];
const withStatus = (status: string) => ({ metadata: { operation_result: { status } } });
const rejected = (operationsWithResults: OperationContentsAndResult[]) =>
  new TezosOperationError(
    [{ kind: "temporary", id: "proto.alpha.contract.balance_too_low" }],
    "The batch was rejected",
    operationsWithResults
  );

describe("dryRunBatchWithLocator", () => {
  const owner = mockImplicitAccount(0);
  const batch = makeAccountOperations(
    owner,
    owner,
    [0, 1, 2, 3, 4].map(index => mockTezOperation(index))
  );

  it("returns the estimate of a batch that goes through, after one request", async () => {
    const estimated = { ...batch, estimates: [] };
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
    });
    expect(estimateFn).not.toHaveBeenCalled();
  });

  it("blames no item when the network fails or the signer is not revealed", async () => {
    const causes = [
      new Error("Failed to fetch"),
      new CustomError("Signer address is not revealed on the ghostnet."),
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
      errorMessage: "Signer address is not revealed on the ghostnet.",
    });
  });
});

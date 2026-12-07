import { GHOSTNET, isAccountRevealed, makeToolkit } from "@maroni/tezos";
import { type Estimate, TezosToolkit } from "@taquito/taquito";

import { makeAccountOperations } from "./AccountOperations";
import { estimate } from "./estimate";
import { mockImplicitAccount, mockTezOperation } from "./testUtils";
import { executeParams } from "../../test-utils/src/executeParams";

vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  makeToolkit: vi.fn(),
  isAccountRevealed: vi.fn(),
}));

const accountOperations = makeAccountOperations(mockImplicitAccount(1), mockImplicitAccount(1), [
  mockTezOperation(0),
]);

const makeMockToolkit = (batch: () => Promise<Estimate[]>): TezosToolkit => {
  const toolkit = new TezosToolkit(GHOSTNET.rpcUrl);
  vi.spyOn(toolkit.estimate, "batch").mockImplementation(batch);
  return toolkit;
};

describe("estimate", () => {
  describe("Error handling", () => {
    it("Catches unrevealed account", async () => {
      vi.mocked(isAccountRevealed).mockResolvedValue(false);

      vi.mocked(makeToolkit).mockResolvedValue(
        makeMockToolkit(vi.fn().mockRejectedValue(new Error("Batch estimation failed")))
      );

      await expect(async () => estimate(accountOperations, GHOSTNET)).rejects.toThrow(
        "Signer address is not revealed on the ghostnet."
      );
    });
  });

  it("returns estimated operations", async () => {
    const estimateResult = [
      {
        burnFeeMutez: 0,
        consumedMilligas: 168681,
        gasLimit: 169,
        minimalFeeMutez: 269,
        operationFeeMutez: 168.9,
        storageLimit: 0,
        suggestedFeeMutez: 289,
        totalCost: 269,
        usingBaseFeeMutez: 269,
      },
    ];

    const processedEstimateResult = {
      ...accountOperations,
      estimates: [executeParams({ fee: 289, gasLimit: 169 })],
    };

    vi.mocked(makeToolkit).mockResolvedValue(
      makeMockToolkit(vi.fn().mockResolvedValue(estimateResult))
    );

    const result = await estimate(accountOperations, GHOSTNET);

    expect(result).toEqual(processedEstimateResult);
  });

  it("can deal with the reveal estimation", async () => {
    const estimateResult = [
      {
        burnFeeMutez: 0,
        consumedMilligas: 1,
        gasLimit: 2,
        minimalFeeMutez: 3,
        operationFeeMutez: 4,
        storageLimit: 5,
        suggestedFeeMutez: 6,
        totalCost: 7,
        usingBaseFeeMutez: 8,
      },
      {
        burnFeeMutez: 0,
        consumedMilligas: 168681,
        gasLimit: 169,
        minimalFeeMutez: 269,
        operationFeeMutez: 168.9,
        storageLimit: 0,
        suggestedFeeMutez: 289,
        totalCost: 269,
        usingBaseFeeMutez: 269,
      },
    ];

    const processedEstimateResult = {
      ...accountOperations,
      estimates: [executeParams({ fee: 289, gasLimit: 169 })],
      revealEstimate: executeParams({ fee: 7, gasLimit: 2, storageLimit: 5 }),
    };

    vi.mocked(makeToolkit).mockResolvedValue(
      makeMockToolkit(vi.fn().mockResolvedValue(estimateResult))
    );

    const result = await estimate(accountOperations, GHOSTNET);

    expect(result).toEqual(processedEstimateResult);
  });
});

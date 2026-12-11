import {
  estimate,
  makeAccountOperations,
  mockDelegationOperation,
  mockImplicitAccount,
  mockTezOperation,
} from "@maroni/core";
import { executeParams } from "@maroni/test-utils";
import { DefaultNetworks, MAINNET } from "@maroni/tezos";

import { estimateAndUpdateBatch } from "./estimateAndUpdateBatch";
import { makeStore } from "../store";

vi.mock("@maroni/core");

describe("estimateAndUpdateBatch", () => {
  describe.each(DefaultNetworks)("on $name", network => {
    it("adds an operation to batch if the estimation succeeds", async () => {
      const store = makeStore();

      const operation = mockTezOperation(1);
      vi.mocked(estimate).mockResolvedValueOnce({
        type: "implicit",
        operations: [],
        sender: mockImplicitAccount(0),
        signer: mockImplicitAccount(0),
        network: MAINNET,
        estimates: [executeParams()],
      });
      const accountOperations = makeAccountOperations(
        mockImplicitAccount(1),
        mockImplicitAccount(1),
        [operation]
      );
      await store.dispatch(estimateAndUpdateBatch(accountOperations, network));

      expect(estimate).toHaveBeenCalledWith(accountOperations, network);
      expect(store.getState().batches[network.name]).toEqual([accountOperations]);
    });

    it("doesn't add an operation to batch if the estimation fails", async () => {
      const store = makeStore();
      // add one operation to avoid false negatives
      const operation = mockTezOperation(1);
      const accountOperations = makeAccountOperations(
        mockImplicitAccount(1),
        mockImplicitAccount(1),
        [operation]
      );

      vi.mocked(estimate).mockResolvedValueOnce({
        ...accountOperations,
        network: MAINNET,
        estimates: [executeParams()],
      });

      await store.dispatch(estimateAndUpdateBatch(accountOperations, network));

      expect(store.getState().batches[network.name]).toEqual([accountOperations]);

      const failedOperation = mockDelegationOperation(0);
      const failedFormOperations = {
        ...accountOperations,
        operations: [failedOperation],
      };
      const action = estimateAndUpdateBatch(failedFormOperations, network);
      vi.mocked(estimate).mockRejectedValueOnce(new Error("Estimation failed"));

      await expect(async () => store.dispatch(action)).rejects.toThrow("Estimation failed");
      expect(vi.mocked(estimate)).toHaveBeenCalledWith(accountOperations, network);
      expect(store.getState().batches[network.name]).toEqual([accountOperations]);
    });
  });
});

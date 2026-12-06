import {
  delegationFixture,
  mockImplicitAccount,
  originationFixture,
  tokenTransferFixture,
  transactionFixture,
} from "@maroni/core";
import { makeQueryClient, queryKeys } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";
import * as tzkt from "@maroni/tzkt";
import { type TzktCombinedOperation } from "@maroni/tzkt";

import { filterDuplicatedTokenTransfers, prefetchOperations } from "./useGetOperations";

test("filterDuplicatedTokenTransfers", () => {
  const operations: TzktCombinedOperation[] = [
    transactionFixture({ id: 0 }),
    delegationFixture({ id: 1 }),
    transactionFixture({ id: 2 }),
    originationFixture({ id: 3 }),
    tokenTransferFixture({ id: 4, transactionId: 1 }),
    tokenTransferFixture({ id: 5, originationId: 3 }),
    originationFixture({ id: 6 }),
    delegationFixture({ id: 7 }),
    tokenTransferFixture({ id: 8, transactionId: 9 }),
    transactionFixture({ id: 9 }),
  ];

  expect(filterDuplicatedTokenTransfers(operations)).toEqual([
    transactionFixture({ id: 0 }),
    delegationFixture({ id: 1 }),
    transactionFixture({ id: 2 }),
    originationFixture({ id: 3 }),
    tokenTransferFixture({ id: 5, originationId: 3 }),
    originationFixture({ id: 6 }),
    delegationFixture({ id: 7 }),
    transactionFixture({ id: 9 }),
  ]);
});

describe("prefetchOperations", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("populates the infinite query cache for the given accounts", async () => {
    const account = mockImplicitAccount(0);
    const tx = transactionFixture({ id: 42 });
    const spy = vi.spyOn(tzkt, "getCombinedOperations").mockResolvedValue([tx]);
    vi.spyOn(tzkt, "getRelatedTokenTransfers").mockResolvedValue([]);

    const queryClient = makeQueryClient();
    await prefetchOperations(queryClient, MAINNET, [account]);

    expect(spy).toHaveBeenCalledTimes(1);
    const cached = queryClient.getQueryData<{
      pages: TzktCombinedOperation[][];
      pageParams: unknown[];
    }>(queryKeys.operations(MAINNET, [account.address.pkh]));
    expect(cached?.pages).toEqual([[tx]]);
  });

  it("is a no-op when accounts list is empty", async () => {
    const spy = vi.spyOn(tzkt, "getCombinedOperations");
    const queryClient = makeQueryClient();

    await prefetchOperations(queryClient, MAINNET, []);

    expect(spy).not.toHaveBeenCalled();
  });
});

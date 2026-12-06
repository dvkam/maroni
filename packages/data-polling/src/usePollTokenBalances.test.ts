import { waitFor } from "@testing-library/react";
import { mockNFTToken } from "@maroni/core";
import { makeQueryClient, makeStore, queryKeys } from "@maroni/state";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { getTokenBalances } from "@maroni/tzkt";

import { renderHook } from "./testUtils";
import { usePollTokenBalances } from "./usePollTokenBalances";

vi.mock("@maroni/tzkt");

describe("usePollTokenBalances", () => {
  it("fetches token balances and stores them in query cache", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    vi.mocked(getTokenBalances).mockResolvedValue([
      mockNFTToken(0, mockImplicitAddress(0).pkh),
      mockNFTToken(1, mockImplicitAddress(0).pkh, { balance: "5" }),
      mockNFTToken(0, mockImplicitAddress(1).pkh, { lastLevel: 5 }),
    ]);

    renderHook(() => usePollTokenBalances(), { store, queryClient });

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.tokenBalances(MAINNET))).toBeDefined()
    );

    expect(queryClient.getQueryData(queryKeys.tokenBalances(MAINNET))).toEqual({
      [mockImplicitAddress(0).pkh]: [
        {
          balance: "1",
          contract: "KT1QuofAgnsWffHzLA7D78rxytJruGHDe7XG",
          lastLevel: undefined,
          tokenId: "0",
        },
        {
          balance: "5",
          contract: "KT1CSKPf2jeLpMmrgKquN2bCjBTkAcAdRVDy",
          lastLevel: undefined,
          tokenId: "1",
        },
      ],
      [mockImplicitAddress(1).pkh]: [
        {
          balance: "1",
          contract: "KT1QuofAgnsWffHzLA7D78rxytJruGHDe7XG",
          lastLevel: 5,
          tokenId: "0",
        },
      ],
    });
  });
});

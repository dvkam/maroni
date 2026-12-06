import { makeQueryClient, makeStore, queryKeys } from "@umami/state";
import { MAINNET } from "@umami/tezos";
import { getLatestBlock } from "@umami/tzkt";

import { renderHook, waitFor } from "./testUtils";
import { usePollBlock } from "./usePollBlock";

vi.mock("@umami/tzkt");

describe("usePollBlock", () => {
  it("fetches the latest block and stores it in query cache", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    vi.mocked(getLatestBlock).mockResolvedValue({ level: 123, cycle: 5 });

    renderHook(() => usePollBlock(), { store, queryClient });

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.latestBlock(MAINNET))).toBeDefined()
    );
    expect(queryClient.getQueryData(queryKeys.latestBlock(MAINNET))).toEqual({
      level: 123,
      cycle: 5,
    });
  });
});

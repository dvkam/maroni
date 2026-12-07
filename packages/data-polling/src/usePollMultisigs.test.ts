import { getRelevantMultisigContracts, multisigsFixture } from "@maroni/multisig";
import { makeQueryClient, makeStore, queryKeys } from "@maroni/state";
import { BLOCK_TIME, MAINNET } from "@maroni/tezos";

import { act, renderHook, waitFor } from "./testUtils";
import { usePollMultisigs } from "./usePollMultisigs";

vi.mock("@maroni/multisig", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/multisig")),
  getRelevantMultisigContracts: vi.fn(),
}));

describe("usePollMultisigs", () => {
  it("fetches multisigs and stores them in query cache", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    vi.mocked(getRelevantMultisigContracts).mockResolvedValue(multisigsFixture);

    renderHook(() => usePollMultisigs(), { store, queryClient });

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.multisigs(MAINNET))).toBeDefined()
    );

    expect(queryClient.getQueryData(queryKeys.multisigs(MAINNET))).toEqual(multisigsFixture);
  });

  it.each([
    { multisigs: [], blocks: 3 },
    { multisigs: multisigsFixture, blocks: 1 },
  ])("refetches after $blocks blocks", async ({ multisigs, blocks }) => {
    vi.useFakeTimers();
    try {
      vi.mocked(getRelevantMultisigContracts).mockReset().mockResolvedValue(multisigs);
      const { result, queryClient } = renderHook(() => {
        const query = usePollMultisigs();
        return { isSuccess: query.isSuccess };
      });
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(result.current.isSuccess).toBe(true);
      expect(queryClient.getQueryData(queryKeys.multisigs(MAINNET))).toEqual(multisigs);

      await act(async () => vi.advanceTimersByTimeAsync((blocks - 1) * BLOCK_TIME));
      expect(getRelevantMultisigContracts).toHaveBeenCalledTimes(1);

      await act(async () => vi.advanceTimersByTimeAsync(BLOCK_TIME));
      expect(getRelevantMultisigContracts).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

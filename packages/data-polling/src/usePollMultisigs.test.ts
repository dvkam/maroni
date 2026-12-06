import { getRelevantMultisigContracts, multisigsFixture } from "@umami/multisig";
import { makeStore } from "@umami/state";
import { BLOCK_TIME } from "@umami/tezos";

import { act, renderHook, waitFor } from "./testUtils";
import { usePollMultisigs } from "./usePollMultisigs";

vi.mock("@umami/multisig", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@umami/multisig")),
  getRelevantMultisigContracts: vi.fn(),
}));

describe("usePollMultisigs", () => {
  it("fetches multisigs and updates the state", async () => {
    const store = makeStore();
    vi.mocked(getRelevantMultisigContracts).mockResolvedValue(multisigsFixture);

    renderHook(() => usePollMultisigs(), { store });

    await waitFor(() => expect(getRelevantMultisigContracts).toHaveBeenCalledTimes(1));

    const expected = [
      { ...multisigsFixture[0], label: "Multisig Account 0", type: "multisig" },
      { ...multisigsFixture[1], label: "Multisig Account 1", type: "multisig" },
      { ...multisigsFixture[2], label: "Multisig Account 2", type: "multisig" },
    ];

    expect(store.getState().multisigs.items).toEqual(expected);
  });

  it.each([
    { multisigs: [], blocks: 3 },
    { multisigs: multisigsFixture, blocks: 1 },
  ])("refetches after $blocks blocks", async ({ multisigs, blocks }) => {
    vi.useFakeTimers();
    try {
      vi.mocked(getRelevantMultisigContracts).mockReset().mockResolvedValue(multisigs);
      const { result } = renderHook(() => usePollMultisigs());
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(result.current.isSuccess).toBe(true);

      await act(() => vi.advanceTimersByTimeAsync((blocks - 1) * BLOCK_TIME));
      expect(getRelevantMultisigContracts).toHaveBeenCalledTimes(1);

      await act(() => vi.advanceTimersByTimeAsync(BLOCK_TIME));
      expect(getRelevantMultisigContracts).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

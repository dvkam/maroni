import { mockMultisigAccount } from "@maroni/core";
import { getPendingOperations, multisigPendingOpsFixtures } from "@maroni/multisig";
import { addTestAccount, makeQueryClient, makeStore, queryKeys } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { renderHook, waitFor } from "./testUtils";
import { usePollPendingOperations } from "./usePollPendingOperations";

vi.mock("@maroni/multisig", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/multisig")),
  getPendingOperations: vi.fn(),
}));

describe("usePollPendingOperations", () => {
  it("fetches pending operations and stores them in query cache", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    vi.mocked(getPendingOperations).mockResolvedValue(multisigPendingOpsFixtures);
    addTestAccount(store, mockMultisigAccount(0), queryClient);

    renderHook(() => usePollPendingOperations(), { store, queryClient });

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.pendingOperations(MAINNET))).toBeDefined()
    );
    const bigMapId = multisigPendingOpsFixtures[0]!.bigmapId;
    expect(queryClient.getQueryData(queryKeys.pendingOperations(MAINNET))).toEqual({
      [bigMapId]: multisigPendingOpsFixtures,
    });
  });
});

import { type QueryClient } from "@tanstack/react-query";
import { type MaroniStore, makeQueryClient, makeStore, setLatestBlockData } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { useOperationStatus } from "./useOperationStatus";
import { renderHook } from "../../testUtils";

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("useOperationStatus", () => {
  it("returns 'applied' if the operation is applied and the block is finalised", () => {
    setLatestBlockData(queryClient, MAINNET, { level: 2, cycle: 2 });
    const {
      result: { current: status },
    } = renderHook(() => useOperationStatus(0, "applied"), { store, queryClient });

    expect(status).toBe("applied");
  });

  it('returns "applied" if the operation\'s status is unknown and the block is finalised', () => {
    setLatestBlockData(queryClient, MAINNET, { level: 2, cycle: 2 });
    const {
      result: { current: status },
    } = renderHook(() => useOperationStatus(0, undefined), { store, queryClient });

    expect(status).toBe("applied");
  });

  it("returns 'pending' if the operation is applied but the block has not been finalised yet", () => {
    setLatestBlockData(queryClient, MAINNET, { level: 0, cycle: 2 });
    const {
      result: { current: status },
    } = renderHook(() => useOperationStatus(0, "applied"), { store, queryClient });

    expect(status).toBe("pending");
  });

  it.each(["failed", "backtracked", "skipped"] as const)(
    "renders a crossed circle if the operation has status: %s",
    opStatus => {
      setLatestBlockData(queryClient, MAINNET, { level: 0, cycle: 2 });
      const {
        result: { current: status },
      } = renderHook(() => useOperationStatus(2, opStatus), { store, queryClient });

      expect(status).toBe("failed");
    }
  );
});

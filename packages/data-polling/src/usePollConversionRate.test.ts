import { makeQueryClient, makeStore, queryKeys } from "@maroni/state";
import { getTezosPriceInUSD } from "@maroni/tzkt";

import { renderHook, waitFor } from "./testUtils";
import { usePollConversionRate } from "./usePollConversionRate";

vi.mock("@maroni/tzkt");

describe("usePollConversionRate", () => {
  it("fetches conversion rate and stores it in query cache", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();

    vi.mocked(getTezosPriceInUSD).mockResolvedValue(123);

    renderHook(() => usePollConversionRate(), { store, queryClient });

    await waitFor(() => expect(queryClient.getQueryData(queryKeys.conversionRate())).toBeDefined());
    expect(queryClient.getQueryData(queryKeys.conversionRate())).toEqual(123);
  });
});

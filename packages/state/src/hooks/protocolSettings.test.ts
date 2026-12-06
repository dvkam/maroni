import { MAINNET, SHADOWNET, getProtocolSettings } from "@maroni/tezos";

import { useGetProtocolSettings } from "./protocolSettings";
import { makeQueryClient, setProtocolSettingsData } from "../queries";
import { networksActions } from "../slices";
import { makeStore } from "../store";
import { renderHook, waitFor } from "../testUtils";

vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual("@maroni/tezos")),
  getProtocolSettings: vi.fn(),
}));

describe("useGetProtocolSettings", () => {
  it("returns the protocol settings for the selected network", () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    setProtocolSettingsData(queryClient, MAINNET, {
      unstakeFinalizationDelay: 6,
      consensusRightsDelay: 3,
      tz5AccountEnable: false,
    });
    setProtocolSettingsData(queryClient, SHADOWNET, {
      unstakeFinalizationDelay: 2,
      consensusRightsDelay: 1,
      tz5AccountEnable: true,
    });

    const {
      result: { current: protocolSettings },
    } = renderHook(() => useGetProtocolSettings(), { store, queryClient });

    expect(protocolSettings).toEqual({
      unstakeFinalizationDelay: 6,
      consensusRightsDelay: 3,
      tz5AccountEnable: false,
    });
  });

  it("falls back to default protocol settings when the selected network has none cached", () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    const customNetwork = { ...SHADOWNET, name: "custom" };
    store.dispatch(networksActions.upsertNetwork(customNetwork));
    store.dispatch(networksActions.setCurrent(customNetwork));

    const {
      result: { current: protocolSettings },
    } = renderHook(() => useGetProtocolSettings(), { store, queryClient });

    expect(protocolSettings).toEqual({
      unstakeFinalizationDelay: 4,
      consensusRightsDelay: 2,
      tz5AccountEnable: false,
    });
  });

  it("fetches protocol settings when an uncached preferredNetwork differs from selected network", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    type ProtocolSettingsResponse = Awaited<ReturnType<typeof getProtocolSettings>>;
    vi.mocked(getProtocolSettings).mockResolvedValue({
      consensus_rights_delay: 2,
      unstake_finalization_delay: 3,
      tz5_account_enable: true,
    } as unknown as ProtocolSettingsResponse);

    const { result } = renderHook(() => useGetProtocolSettings(SHADOWNET), { store, queryClient });

    await waitFor(() =>
      expect(result.current).toEqual({
        unstakeFinalizationDelay: 3,
        consensusRightsDelay: 2,
        tz5AccountEnable: true,
      })
    );
    expect(getProtocolSettings).toHaveBeenCalledWith(SHADOWNET);
  });
});

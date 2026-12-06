import { makeQueryClient, makeStore, queryKeys } from "@maroni/state";
import { MAINNET, getProtocolSettings } from "@maroni/tezos";

import { renderHook, waitFor } from "./testUtils";
import { usePollProtocolSettings } from "./usePollProtocolSettings";

vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  getProtocolSettings: vi.fn(),
}));

describe("usePollProtocolSettings", () => {
  it("derives the unstake finalization delay from pre-Rio constants", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    vi.mocked(getProtocolSettings).mockResolvedValue({
      max_slashing_period: 5,
      consensus_rights_delay: 123,
      adaptive_issuance_activation_vote_enable: false,
    } as unknown as Awaited<ReturnType<typeof getProtocolSettings>>);

    renderHook(() => usePollProtocolSettings(), { store, queryClient });

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.protocolSettings(MAINNET))).toBeDefined()
    );
    expect(queryClient.getQueryData(queryKeys.protocolSettings(MAINNET))).toEqual({
      unstakeFinalizationDelay: 128,
      consensusRightsDelay: 123,
      tz5AccountEnable: false,
    });
  });

  it("uses the unstake_finalization_delay constant exposed since Rio (022)", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    type ProtocolSettingsResponse = Awaited<ReturnType<typeof getProtocolSettings>>;
    vi.mocked(getProtocolSettings).mockResolvedValue({
      denunciation_period: 1,
      slashing_delay: 1,
      unstake_finalization_delay: 3,
      consensus_rights_delay: 2,
      tz5_account_enable: true,
    } as unknown as ProtocolSettingsResponse);

    renderHook(() => usePollProtocolSettings(), { store, queryClient });

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.protocolSettings(MAINNET))).toBeDefined()
    );
    expect(queryClient.getQueryData(queryKeys.protocolSettings(MAINNET))).toEqual({
      unstakeFinalizationDelay: 3,
      consensusRightsDelay: 2,
      tz5AccountEnable: true,
    });
  });
});

import { type QueryClient } from "@tanstack/react-query";
import {
  type PollingStatus,
  type UmamiStore,
  makeQueryClient,
  makeStore,
  queryKeys,
} from "@maroni/state";

import { renderHook } from "./testUtils";
import { useDataPolling } from "./useDataPolling";
import { usePollAccountStates } from "./usePollAccountStates";
import { usePollBakers } from "./usePollBakers";
import { usePollBlock } from "./usePollBlock";
import { usePollConversionRate } from "./usePollConversionRate";
import { usePollMultisigs } from "./usePollMultisigs";
import { usePollPendingOperations } from "./usePollPendingOperations";
import { usePollProtocolSettings } from "./usePollProtocolSettings";
import { usePollTokenBalances } from "./usePollTokenBalances";
import { usePollUnstakeRequests } from "./usePollUnstakeRequests";

vi.mock("./usePollBakers");
const usePollBakersMock = vi.mocked(usePollBakers);

vi.mock("./usePollBlock");
const usePollBlockMock = vi.mocked(usePollBlock);

vi.mock("./usePollConversionRate");
const usePollConversionRateMock = vi.mocked(usePollConversionRate);

vi.mock("./usePollMultisigs");
const usePollMultisigsMock = vi.mocked(usePollMultisigs);

vi.mock("./usePollPendingOperations");
const usePollPendingOperationsMock = vi.mocked(usePollPendingOperations);

vi.mock("./usePollAccountStates");
const usePollAccountStatesMock = vi.mocked(usePollAccountStates);

vi.mock("./usePollTokenBalances");
const usePollTokenBalancesMock = vi.mocked(usePollTokenBalances);

vi.mock("./usePollUnstakeRequests");
const usePollUnstakeRequestsMock = vi.mocked(usePollUnstakeRequests);

vi.mock("./usePollProtocolSettings");
const usePollProtocolSettingsMock = vi.mocked(usePollProtocolSettings);

let store: UmamiStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("useDataPolling", () => {
  describe("isLoading", () => {
    it.each([
      { hookName: "usePollAccountStates", mock: usePollAccountStatesMock },
      { hookName: "usePollBakers", mock: usePollBakersMock },
      { hookName: "usePollBlock", mock: usePollBlockMock },
      { hookName: "usePollConversionRate", mock: usePollConversionRateMock },
      { hookName: "usePollMultisigs", mock: usePollMultisigsMock },
      { hookName: "usePollPendingOperations", mock: usePollPendingOperationsMock },
      { hookName: "usePollProtocolSettings", mock: usePollProtocolSettingsMock },
      { hookName: "usePollTokenBalances", mock: usePollTokenBalancesMock },
      { hookName: "usePollUnstakeRequests", mock: usePollUnstakeRequestsMock },
    ])("is true when the data is being fetched by $hookName", ({ mock }) => {
      [
        usePollAccountStatesMock,
        usePollBakersMock,
        usePollBlockMock,
        usePollConversionRateMock,
        usePollMultisigsMock,
        usePollPendingOperationsMock,
        usePollProtocolSettingsMock,
        usePollTokenBalancesMock,
        usePollUnstakeRequestsMock,
      ].forEach(hookMock => {
        // @ts-expect-error TS2590
        hookMock.mockReturnValue({
          isFetching: hookMock === mock,
          dataUpdatedAt: 1,
        });
      });

      renderHook(() => useDataPolling(), { store, queryClient });

      const status = queryClient.getQueryData<PollingStatus>(queryKeys.pollingStatus());
      expect(status?.isLoading).toBe(true);
    });
  });

  describe("lastTimeUpdated", () => {
    it.each([
      { hookName: "usePollAccountStates", mock: usePollAccountStatesMock },
      { hookName: "usePollBakers", mock: usePollBakersMock },
      { hookName: "usePollBlock", mock: usePollBlockMock },
      { hookName: "usePollConversionRate", mock: usePollConversionRateMock },
      { hookName: "usePollMultisigs", mock: usePollMultisigsMock },
      { hookName: "usePollPendingOperations", mock: usePollPendingOperationsMock },
      { hookName: "usePollProtocolSettings", mock: usePollProtocolSettingsMock },
      { hookName: "usePollTokenBalances", mock: usePollTokenBalancesMock },
      { hookName: "usePollUnstakeRequests", mock: usePollUnstakeRequestsMock },
    ])("is set to the lastUpdatedAt of the $hookName hook if it is the latest one", ({ mock }) => {
      [
        usePollAccountStatesMock,
        usePollBakersMock,
        usePollBlockMock,
        usePollConversionRateMock,
        usePollMultisigsMock,
        usePollPendingOperationsMock,
        usePollProtocolSettingsMock,
        usePollTokenBalancesMock,
        usePollUnstakeRequestsMock,
      ].forEach(hookMock => {
        hookMock.mockReturnValue({
          isFetching: false,
          dataUpdatedAt: hookMock === mock ? 1000 : 1,
        } as unknown as ReturnType<typeof hookMock>);
      });

      renderHook(() => useDataPolling(), { store, queryClient });

      const status = queryClient.getQueryData<PollingStatus>(queryKeys.pollingStatus());
      expect(status?.lastTimeUpdated).toBe("Thu, 01 Jan 1970 00:00:01 GMT");
    });

    it.each([
      { hookName: "usePollAccountStates", mock: usePollAccountStatesMock },
      { hookName: "usePollBakers", mock: usePollBakersMock },
      { hookName: "usePollBlock", mock: usePollBlockMock },
      { hookName: "usePollConversionRate", mock: usePollConversionRateMock },
      { hookName: "usePollMultisigs", mock: usePollMultisigsMock },
      { hookName: "usePollPendingOperations", mock: usePollPendingOperationsMock },
      { hookName: "usePollProtocolSettings", mock: usePollProtocolSettingsMock },
      { hookName: "usePollTokenBalances", mock: usePollTokenBalancesMock },
      { hookName: "usePollUnstakeRequests", mock: usePollUnstakeRequestsMock },
    ])("does not change lastTimeUpdated if $hookName is loading", ({ mock }) => {
      [
        usePollAccountStatesMock,
        usePollBakersMock,
        usePollBlockMock,
        usePollConversionRateMock,
        usePollMultisigsMock,
        usePollPendingOperationsMock,
        usePollProtocolSettingsMock,
        usePollTokenBalancesMock,
        usePollUnstakeRequestsMock,
      ].forEach(hookMock => {
        hookMock.mockReturnValue({
          isFetching: hookMock === mock,
          dataUpdatedAt: 1000,
        } as unknown as ReturnType<typeof hookMock>);
      });

      renderHook(() => useDataPolling(), { store, queryClient });

      const status = queryClient.getQueryData<PollingStatus>(queryKeys.pollingStatus());
      expect(status?.lastTimeUpdated).toBeNull();
    });
  });
});

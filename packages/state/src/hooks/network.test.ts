import { type QueryClient } from "@tanstack/react-query";
import { rawAccountFixture } from "@maroni/core";
import {
  EtherlinkMichelsonNetworks,
  MAINNET,
  SHADOWNET,
  mockImplicitAddress,
  networkSelectionId,
} from "@maroni/tezos";

import { useGetAccountState } from "./assets";
import {
  useAvailableNetworks,
  useBuyTezUrl,
  useFindNetwork,
  useSelectNetwork,
  useSelectedNetwork,
} from "./network";
import { makeQueryClient, setAccountStatesData } from "../queries";
import { networksActions } from "../slices";
import { type MaroniStore, makeStore } from "../store";
import { act, renderHook } from "../testUtils";

let store: MaroniStore;
let queryClient: QueryClient;
beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("networkHooks", () => {
  describe("useSelectedNetwork", () => {
    it("returns mainnet by default", () => {
      const {
        result: { current },
      } = renderHook(() => useSelectedNetwork());
      expect(current.name).toEqual("mainnet");
    });

    it("returns selected network", () => {
      store.dispatch(networksActions.setCurrent(SHADOWNET));

      const {
        result: { current },
      } = renderHook(() => useSelectedNetwork(), { store });
      expect(current.name).toEqual("shadownet");
    });
  });

  it("keeps an unknown restored Etherlink preset selected until the user switches", () => {
    const unavailable = { ...EtherlinkMichelsonNetworks[0]!, name: "unavailable" };
    store.dispatch(networksActions.setCurrent(unavailable));
    const { result } = renderHook(() => useSelectedNetwork(), { store });
    expect(result.current).toEqual(unavailable);
  });

  it("keeps legacy L1 and Etherlink selectors distinct when their names match", () => {
    const preset = EtherlinkMichelsonNetworks[0]!;
    const custom = { ...SHADOWNET, name: preset.name };
    store.dispatch(networksActions.upsertNetwork(custom));
    const { result } = renderHook(() => useSelectNetwork(), { store });
    act(() => result.current(networkSelectionId(preset)));
    expect(store.getState().networks.current).toEqual(preset);
    act(() => result.current(networkSelectionId(custom)));
    expect(store.getState().networks.current).toEqual(custom);
  });

  describe("useBuyTezUrl", () => {
    it("for mainnet - returns customized mainnet url", () => {
      store.dispatch(networksActions.setCurrent(MAINNET));

      const {
        result: { current },
      } = renderHook(() => useBuyTezUrl("pkh123"), { store });
      expect(current).toEqual(
        `${MAINNET.buyTezUrl}/default/widget/?commodity=XTZ&address=pkh123&network=tezos&commodity_id=xtz.simple.tezos`
      );
    });

    it("for others - returns url from network setting", () => {
      store.dispatch(networksActions.setCurrent(SHADOWNET));

      const {
        result: { current },
      } = renderHook(() => useBuyTezUrl("pkh123"), { store });
      expect(current).toEqual(SHADOWNET.buyTezUrl);
    });
  });

  describe("useAvailableNetworks", () => {
    it("returns default networks by default", () => {
      const {
        result: { current },
      } = renderHook(() => useAvailableNetworks(), { store });
      expect(current).toEqual([MAINNET, SHADOWNET]);
    });

    it("returns custom networks if any", () => {
      const customNetwork = { ...SHADOWNET, name: "custom" };
      store.dispatch(networksActions.upsertNetwork(customNetwork));
      const {
        result: { current },
      } = renderHook(() => useAvailableNetworks(), { store });
      expect(current).toEqual([MAINNET, SHADOWNET, customNetwork]);
    });
  });

  describe("useSelectNetwork", () => {
    beforeEach(() =>
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          balance: 10000,
          delegate: null,
          stakedBalance: 1,
          unstakedBalance: 1234,
        }),
      ])
    );

    it("changes the current network and switches to the target network cache", () => {
      const { result } = renderHook(
        () => ({ selectNetwork: useSelectNetwork(), getAccountState: useGetAccountState() }),
        { store, queryClient }
      );
      act(() => result.current.selectNetwork("shadownet"));

      expect(store.getState().networks.current.name).toEqual("shadownet");
      expect(result.current.getAccountState(mockImplicitAddress(0).pkh)).toBeUndefined();
    });

    it("does nothing if network is not found", () => {
      const { result } = renderHook(
        () => ({ selectNetwork: useSelectNetwork(), getAccountState: useGetAccountState() }),
        { store, queryClient }
      );
      act(() => result.current.selectNetwork("shadownet234"));

      expect(store.getState().networks.current.name).toEqual("mainnet");
      expect(result.current.getAccountState(mockImplicitAddress(0).pkh)).toEqual({
        balance: 8765,
        delegate: null,
        stakedBalance: 1,
      });
    });
  });

  describe("useFindNetwork", () => {
    it("finds network by name", () => {
      const {
        result: { current: findNetwork },
      } = renderHook(() => useFindNetwork(), { store });
      expect(findNetwork("mainnet")).toEqual(MAINNET);
      expect(findNetwork("maiNNet")).toEqual(MAINNET);
    });

    it("returns undefined if network not found", () => {
      const {
        result: { current: findNetwork },
      } = renderHook(() => useFindNetwork(), { store });
      expect(findNetwork("asdasd")).toEqual(undefined);
      expect(findNetwork("mainnetX")).toEqual(undefined);
    });
  });
});

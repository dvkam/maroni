import { type QueryClient } from "@tanstack/react-query";
import { mockImplicitAccount, mockNFTToken } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
  mergeTokensData,
  setTokenBalancesData,
} from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { useNFTFilter } from "./useNFTFilter";
import { act, renderHook } from "../../../testUtils";

let store: MaroniStore;
let queryClient: QueryClient;

const account = mockImplicitAccount(0);
const address = account.address.pkh;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(address));
});

describe("useNFTFilter", () => {
  it("returns sorted nfts", () => {
    const nfts = [
      mockNFTToken(2, address, { lastLevel: 2 }),
      mockNFTToken(0, address, { lastLevel: 0 }),
      mockNFTToken(1, address, { lastLevel: 1 }),
    ] as const;
    setTokenBalancesData(queryClient, MAINNET, [...nfts]);
    mergeTokensData(
      queryClient,
      MAINNET,
      nfts.map(nft => nft.token)
    );

    const {
      result: {
        current: { nfts: sortedNfts },
      },
    } = renderHook(() => useNFTFilter(), { store, queryClient });

    expect(sortedNfts).toEqual([
      expect.objectContaining({ contract: nfts[0].token.contract.address }),
      expect.objectContaining({ contract: nfts[2].token.contract.address }),
      expect.objectContaining({ contract: nfts[1].token.contract.address }),
    ]);
  });

  it("returns sorted checkbox options", () => {
    const nfts = [
      mockNFTToken(2, address, { lastLevel: 2 }),
      mockNFTToken(0, address, { lastLevel: 0 }),
      mockNFTToken(1, address, { lastLevel: 1 }),
    ] as const;
    nfts[1].token.contract.alias = "Contract NAME";
    setTokenBalancesData(queryClient, MAINNET, [...nfts]);
    mergeTokensData(
      queryClient,
      MAINNET,
      nfts.map(nft => nft.token)
    );

    const {
      result: {
        current: { options },
      },
    } = renderHook(() => useNFTFilter(), { store, queryClient });

    expect(options).toEqual([
      ["Contract NAME", nfts[1].token.contract.address],
      [nfts[2].token.contract.address, nfts[2].token.contract.address],
      [nfts[0].token.contract.address, nfts[0].token.contract.address],
    ]);
  });

  it("returns selected options", () => {
    const nfts = [
      mockNFTToken(0, address, { lastLevel: 0 }),
      mockNFTToken(1, address, { lastLevel: 1 }),
    ] as const;
    nfts[0].token.contract.alias = "Contract A";
    nfts[1].token.contract.alias = "Contract B";
    setTokenBalancesData(queryClient, MAINNET, [...nfts]);
    mergeTokensData(
      queryClient,
      MAINNET,
      nfts.map(nft => nft.token)
    );

    const { result } = renderHook(() => useNFTFilter(), { store, queryClient });

    expect(result.current.selected).toEqual([]);

    act(() => {
      result.current
        .getCheckboxProps({ value: nfts[0].token.contract.address })
        .onChange(nfts[0].token.contract.address);
    });

    expect(result.current.selected).toEqual([["Contract A", nfts[0].token.contract.address]]);
  });
});

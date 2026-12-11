import { type FA2TokenBalance, type NFTBalance } from "@maroni/core";
import { hedgehoge, uUSD } from "@maroni/test-utils";
import { DefaultNetworks, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";

import {
  type AssetSearchResult,
  type SearchableAsset,
  buildAssetSearchIndex,
  toSearchableAsset,
} from "./assetSearchIndex";
import { useAssetSearch } from "./useAssetSearch";
import { makeQueryClient, mergeTokensData, setTokenBalancesData } from "../queries";
import { networksActions } from "../slices";
import { makeStore } from "../store";
import { act, renderHook } from "../testUtils";

const alice = mockImplicitAddress(0).pkh;
const bob = mockImplicitAddress(1).pkh;

const asset = (fields: Partial<SearchableAsset> & { key: string }): SearchableAsset => ({
  kind: "token",
  accountPkh: alice,
  contract: mockContractAddress(0).pkh,
  contractAlias: "",
  tokenId: "0",
  symbol: "",
  name: "",
  balance: "1",
  tags: [],
  ...fields,
});

const keys = (result: AssetSearchResult) => result.hits.map(({ key }) => key);

describe("toSearchableAsset", () => {
  it("makes a token without metadata findable by its contract and id", () => {
    const bare: FA2TokenBalance = {
      type: "fa2",
      contract: mockContractAddress(2).pkh,
      tokenId: "17",
      balance: "5",
    };

    const searchable = toSearchableAsset(alice, bare);

    expect(searchable).toEqual({
      key: `${alice}:${mockContractAddress(2).pkh}:17`,
      kind: "token",
      accountPkh: alice,
      contract: mockContractAddress(2).pkh,
      contractAlias: "",
      tokenId: "17",
      symbol: "",
      name: "",
      balance: "5",
      tags: [],
    });
    expect(keys(buildAssetSearchIndex([searchable]).search("17"))).toEqual([searchable.key]);
  });

  it("makes an NFT findable by collection, creator and trait", () => {
    const nft: NFTBalance = {
      type: "nft",
      id: 1,
      contract: mockContractAddress(1).pkh,
      contractAlias: "Tezzardz",
      tokenId: "42",
      displayUri: "ipfs://image",
      totalSupply: "1",
      balance: "1",
      metadata: {
        name: "Tezzard #42",
        creators: ["George Goodwin"],
        attributes: [{ name: "Background", value: "Lavender" }],
      },
    };
    const index = buildAssetSearchIndex([toSearchableAsset(alice, nft)]);

    for (const query of ["tezzardz", "goodwin", "lavender", "background", "#42"]) {
      expect(index.search(query).total).toBe(1);
    }
    expect(index.search("orange").total).toBe(0);
  });
});

describe("buildAssetSearchIndex", () => {
  const index = buildAssetSearchIndex([
    asset({ key: "mention", symbol: "LP", name: "Liquidity for uusd and tez" }),
    asset({ key: "prefix", symbol: "uUSDT", name: "Tether" }),
    asset({ key: "exact", symbol: "uUSD", name: "youves uUSD" }),
    asset({ key: "pokemon", kind: "nft", symbol: "PKMN", name: "Pokémon Card", tokenId: "7" }),
    asset({ key: "bobs", accountPkh: bob, symbol: "uUSD", contract: mockContractAddress(3).pkh }),
  ]);

  it("puts the exact symbol first, then symbols that start with the query, then mentions", () => {
    expect(index.search("uUSD", { accountPkh: alice })).toEqual({
      total: 3,
      hits: [
        { key: "exact", score: 100 },
        { key: "prefix", score: 60 },
        { key: "mention", score: 40 },
      ],
    });
  });

  it("needs every word of the query, in any order, and ignores case and accents", () => {
    expect(keys(index.search("  TEZ liquidity "))).toEqual(["mention"]);
    expect(keys(index.search("liquidity tether"))).toEqual([]);
    expect(keys(index.search("pokemon"))).toEqual(["pokemon"]);
  });

  it("finds by the beginning of a contract address", () => {
    const contractStart = mockContractAddress(3).pkh.slice(0, 12);

    expect(index.search(contractStart)).toEqual({
      total: 1,
      hits: [{ key: "bobs", score: 35 }],
    });
  });

  it("lists everything in catalog order for an empty query, and applies the filters", () => {
    expect(keys(index.search(""))).toEqual(["mention", "prefix", "exact", "pokemon", "bobs"]);
    expect(keys(index.search("", { kind: "nft" }))).toEqual(["pokemon"]);
    expect(keys(index.search("", { kind: "token", accountPkh: bob }))).toEqual(["bobs"]);
    // The limit shortens the list, not the count.
    const limited = index.search("uusd", { limit: 2 });
    expect(limited.total).toBe(4);
    expect(keys(limited)).toEqual(["exact", "bobs"]);
  });

  it("stays correct and quick over 10,000 assets", () => {
    const collections = ["Tezzardz", "Hic et Nunc", "Objkt", "Dogami", "fxhash"];
    const catalog = Array.from({ length: 10_000 }, (_, position) =>
      asset({
        key: `asset-${position}`,
        kind: position % 4 === 0 ? "token" : "nft",
        accountPkh: position % 2 === 0 ? alice : bob,
        contract: mockContractAddress(position % 4).pkh,
        contractAlias: collections[position % collections.length]!,
        tokenId: String(position),
        symbol: position % 4 === 0 ? `TKN${position}` : "",
        name: `${collections[position % collections.length]!} piece number ${position}`,
        tags: ["generative", `trait-${position % 97}`, `artist ${position % 313}`],
      })
    );
    const big = buildAssetSearchIndex(catalog);
    const queries = ["t", "tezz", "piece 9999", "trait-42 dogami", "tkn1", "no such thing", "KT1"];

    const durations = queries.map(query => {
      big.search(query, { limit: 50 });
      const startedAt = performance.now();
      big.search(query, { limit: 50 });
      return performance.now() - startedAt;
    });
    durations.sort((a, b) => a - b);

    expect(big.size).toBe(10_000);
    expect(big.search("piece 9999").hits[0]?.key).toBe("asset-9999");
    const filtered = big.search("tezz", { kind: "nft", accountPkh: bob, limit: 5 });
    // Every fifth asset is a Tezzard; the odd-numbered ones are Bob's NFTs.
    expect(filtered.total).toBe(1000);
    expect(filtered.hits).toHaveLength(5);
    // Not a benchmark: this run is instrumented for coverage and shares its machine, and a
    // query that takes about 1 ms in the app has taken 33 ms here. The bound only catches a
    // change that makes a query grow faster than the catalog does.
    expect(durations[Math.floor(durations.length / 2)]).toBeLessThan(250);
  });
});

describe("useAssetSearch", () => {
  it("searches the tokens of all accounts on the selected network, from the cache", () => {
    const [network, otherNetwork] = DefaultNetworks;
    const store = makeStore();
    const queryClient = makeQueryClient();
    store.dispatch(networksActions.setCurrent(network!));
    const usd = uUSD({ pkh: alice });
    const hedgehog = hedgehoge({ pkh: bob });
    mergeTokensData(queryClient, network!, [usd.token, hedgehog.token]);
    setTokenBalancesData(queryClient, network!, [usd, hedgehog]);

    const view = renderHook(({ query }) => useAssetSearch(query, { limit: 10 }), {
      store,
      queryClient,
      initialProps: { query: "" },
    });

    expect(view.result.current).toMatchObject({ catalogSize: 2, total: 2 });

    view.rerender({ query: "youves" });
    expect(view.result.current.matches).toEqual([
      {
        score: 40,
        asset: {
          key: `${alice}:${usd.token.contract.address}:0`,
          kind: "token",
          accountPkh: alice,
          contract: usd.token.contract.address,
          contractAlias: "",
          tokenId: "0",
          symbol: "uUSD",
          name: "youves uUSD",
          balance: usd.balance,
          tags: [],
        },
      },
    ]);

    // Another network has its own catalog.
    act(() => {
      store.dispatch(networksActions.setCurrent(otherNetwork!));
    });
    expect(view.result.current).toEqual({ catalogSize: 0, total: 0, matches: [] });
  });
});

import { useMemo } from "react";

import {
  type AssetSearchFilter,
  type SearchableAsset,
  buildAssetSearchIndex,
  projectAsset,
} from "./assetSearchIndex";
import { useSelectedNetwork } from "../hooks/network";
import {
  type AccountTokenBalancesMap,
  type TokensMap,
  queryKeys,
  useQueryCacheData,
} from "../queries";

export type AssetSearchMatch = { readonly asset: SearchableAsset; readonly score: number };

export type AssetSearch = {
  /** How many assets the wallet holds on the selected network, across all accounts. */
  readonly catalogSize: number;
  /** How many of them match, before `limit`. */
  readonly total: number;
  readonly matches: readonly AssetSearchMatch[];
};

// One pass over the balances, looking each token up once.
const projectCatalog = (
  balances: AccountTokenBalancesMap | undefined,
  tokens: TokensMap | undefined
): SearchableAsset[] => {
  const catalog: SearchableAsset[] = [];
  for (const [accountPkh, accountBalances] of Object.entries(balances ?? {})) {
    for (const { contract, tokenId, balance } of accountBalances ?? []) {
      const token = tokens?.[contract]?.[tokenId];
      if (token !== undefined) {
        catalog.push(projectAsset(accountPkh, token, balance));
      }
    }
  }
  return catalog;
};

/**
 * Searches the tokens and NFTs of all accounts on the selected network.
 *
 * It reads what is already in the query cache and makes no request. The catalog is rebuilt
 * only when the cached balances or tokens change, not on every keystroke.
 */
export const useAssetSearch = (query: string, filter: AssetSearchFilter = {}): AssetSearch => {
  const network = useSelectedNetwork();
  const balances = useQueryCacheData<AccountTokenBalancesMap>(queryKeys.tokenBalances(network));
  const tokens = useQueryCacheData<TokensMap>(queryKeys.tokens(network));

  const catalog = useMemo(() => {
    const assets = projectCatalog(balances, tokens);
    return {
      index: buildAssetSearchIndex(assets),
      byKey: new Map(assets.map(asset => [asset.key, asset])),
    };
  }, [balances, tokens]);

  const { kind, accountPkh, limit } = filter;
  return useMemo(() => {
    const { total, hits } = catalog.index.search(query, { kind, accountPkh, limit });
    return {
      catalogSize: catalog.index.size,
      total,
      matches: hits.flatMap(({ key, score }) => {
        const asset = catalog.byKey.get(key);
        return asset === undefined ? [] : [{ asset, score }];
      }),
    };
  }, [catalog, query, kind, accountPkh, limit]);
};

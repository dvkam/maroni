import { type Token, type TokenBalanceWithToken, fullId } from "@maroni/core";

export type AssetKind = "token" | "nft";

/** One token or NFT held by one account, reduced to the text it can be found by. */
export type SearchableAsset = {
  /** `${accountPkh}:${contract}:${tokenId}` */
  readonly key: string;
  readonly kind: AssetKind;
  readonly accountPkh: string;
  readonly contract: string;
  /** "" when the contract has no alias. */
  readonly contractAlias: string;
  readonly tokenId: string;
  readonly symbol: string;
  readonly name: string;
  readonly balance: string;
  /** Collection, creators, tags and traits. */
  readonly tags: readonly string[];
};

export type AssetSearchFilter = {
  readonly kind?: AssetKind | "all" | undefined;
  readonly accountPkh?: string | undefined;
  /** How many hits to return. `total` still counts all of them. */
  readonly limit?: number | undefined;
};

export type AssetSearchHit = { readonly key: string; readonly score: number };

export type AssetSearchResult = {
  readonly total: number;
  /** Best match first. With an empty query: every asset, in the order of the catalog. */
  readonly hits: readonly AssetSearchHit[];
};

export type AssetSearchIndex = {
  readonly size: number;
  readonly search: (query: string, filter?: AssetSearchFilter) => AssetSearchResult;
};

// Token metadata comes from whoever deployed the contract and has no enforced shape.
const texts = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === "string" && item !== ""
  );

export const projectAsset = (
  accountPkh: string,
  token: Token,
  balance: string
): SearchableAsset => {
  const { metadata } = token;
  const attributes: unknown = metadata?.attributes;
  return {
    key: `${accountPkh}:${fullId(token)}`,
    kind: token.type === "nft" ? "nft" : "token",
    accountPkh,
    contract: token.contract,
    contractAlias: token.contractAlias ?? "",
    tokenId: token.tokenId,
    symbol: texts(metadata?.symbol)[0] ?? "",
    name: texts(metadata?.name)[0] ?? "",
    balance,
    tags: [
      ...texts(token.contractAlias),
      ...texts(metadata?.creators),
      ...texts(metadata?.tags),
      ...(Array.isArray(attributes) ? attributes : []).flatMap((attribute: unknown) =>
        typeof attribute === "object" && attribute !== null
          ? [...texts(Reflect.get(attribute, "name")), ...texts(Reflect.get(attribute, "value"))]
          : []
      ),
    ],
  };
};

export const toSearchableAsset = (
  accountPkh: string,
  asset: TokenBalanceWithToken
): SearchableAsset => projectAsset(accountPkh, asset, asset.balance);

// Lower case and without accents, so "pokemon" finds "Pokémon".
const normalize = (text: string): string => {
  const lower = text.toLowerCase();
  // Most names are plain ASCII and have nothing to strip, which makes this the quick path.
  return /^[ -~]*$/.test(lower)
    ? lower
    : // \p{M}: the accents, which NFKD splits off from their letters.
      lower.normalize("NFKD").replace(/\p{M}+/gu, "");
};

type Entry = {
  readonly asset: SearchableAsset;
  readonly symbol: string;
  readonly contract: string;
  readonly tokenId: string;
  /** The words of the name and of the contract alias. */
  readonly words: readonly string[];
  /** Every searchable field, one per line. A search term never contains a line break. */
  readonly text: string;
};

const EXACT_SYMBOL = 100;
const SYMBOL_PREFIX = 60;
const WORD_PREFIX = 40;
const CONTRACT_PREFIX_OR_TOKEN_ID = 35;
const ANYWHERE = 15;

const scoreTerm = (entry: Entry, term: string): number => {
  if (!entry.text.includes(term)) {
    return 0;
  }
  if (entry.symbol === term) {
    return EXACT_SYMBOL;
  }
  if (entry.symbol.startsWith(term)) {
    return SYMBOL_PREFIX;
  }
  if (entry.words.some(word => word.startsWith(term))) {
    return WORD_PREFIX;
  }
  if (entry.contract.startsWith(term) || entry.tokenId === term) {
    return CONTRACT_PREFIX_OR_TOKEN_ID;
  }
  return ANYWHERE;
};

/**
 * Prepares a catalog for searching by symbol, name, contract, alias, token id and tags.
 *
 * Each asset's text is normalized once, here. A query then scans those strings, which takes
 * about a millisecond for 10,000 assets, so there is no further index to build or keep in step.
 */
export const buildAssetSearchIndex = (assets: readonly SearchableAsset[]): AssetSearchIndex => {
  const entries = assets.map((asset): Entry => {
    const name = normalize(asset.name);
    const alias = normalize(asset.contractAlias);
    const symbol = normalize(asset.symbol);
    const contract = asset.contract.toLowerCase();
    return {
      asset,
      symbol,
      contract,
      tokenId: asset.tokenId,
      words: `${name} ${alias}`.split(/[^\p{L}\p{N}]+/u).filter(word => word !== ""),
      text: [symbol, name, contract, alias, asset.tokenId, ...asset.tags.map(normalize)].join("\n"),
    };
  });

  return {
    size: entries.length,
    search: (query, filter = {}) => {
      const terms = normalize(query)
        .split(/\s+/)
        .filter(term => term !== "");
      const { kind = "all", accountPkh, limit } = filter;

      const matches: { key: string; position: number; score: number }[] = [];
      for (const [position, entry] of entries.entries()) {
        if (
          (kind !== "all" && entry.asset.kind !== kind) ||
          (accountPkh !== undefined && entry.asset.accountPkh !== accountPkh)
        ) {
          continue;
        }
        // Every term has to be found; the score adds up how well each one fits.
        let score = 0;
        let found = true;
        for (const term of terms) {
          const termScore = scoreTerm(entry, term);
          if (termScore === 0) {
            found = false;
            break;
          }
          score += termScore;
        }
        if (found) {
          matches.push({ key: entry.asset.key, position, score });
        }
      }

      if (terms.length > 0) {
        matches.sort((a, b) => b.score - a.score || a.position - b.position);
      }
      const shown = limit === undefined ? matches : matches.slice(0, Math.max(0, limit));
      return { total: matches.length, hits: shown.map(({ key, score }) => ({ key, score })) };
    },
  };
};

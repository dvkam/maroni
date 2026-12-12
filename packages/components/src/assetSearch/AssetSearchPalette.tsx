import {
  type TokenBalanceWithToken,
  thumbnailUri,
  tokenNameSafe,
  tokenPrettyAmount,
  tokenSymbolSafe,
} from "@maroni/core";
import { useAllAccounts, useAssetSearch, useGetToken } from "@maroni/state";
import { type RawPkh, formatPkh, getIPFSurl } from "@maroni/tezos";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";

import { ASSET_SEARCH_LABEL, isAssetSearchShortcut } from "./trigger";
import { useDynamicModalContext } from "../components/DynamicDisclosure";
import { ModalContent, SearchIcon } from "../ui";

/** How many results the palette shows at most. Typing more narrows the rest down. */
export const ASSET_SEARCH_RESULT_LIMIT = 8;

export type AssetSearchChoice = {
  /** The account that holds the asset. */
  readonly owner: RawPkh;
  readonly asset: TokenBalanceWithToken;
};

type Result = AssetSearchChoice & { readonly key: string };

export type AssetSearchPaletteProps = {
  /** Searches only this account's assets. Without it, every account's, each with its label. */
  accountPkh?: RawPkh | undefined;
  /** Draws a token's icon, 36 pixels square, as the app's token lists do. */
  renderTokenIcon: (contract: RawPkh) => ReactNode;
  /** Does what the app's lists do with the asset. The palette has closed by then. */
  onChoose: (choice: AssetSearchChoice) => void;
  /** What the field holds when the palette opens, as if the person had typed it. */
  initialQuery?: string | undefined;
};

const formatCount = (count: number) => count.toLocaleString("en-US");

const statusText = (query: string, shown: number, total: number) => {
  if (query.trim() === "") {
    return total === 0 ? "" : "Search by symbol, name, contract, token ID or collection.";
  }
  if (total === 0) {
    return "No results";
  }
  if (shown < total) {
    return `${formatCount(shown)} of ${formatCount(total)} results. Type more to narrow them down.`;
  }
  return total === 1 ? "1 result" : `${formatCount(total)} results`;
};

// The palette's styles travel with its code, so the app's stylesheet does not grow by them. The
// colours and corners that differ between the apps are variables of the modal (modalSize_palette
// in ui.module.css); the quieter text is the design system's secondary text.
const ellipsis: CSSProperties = {
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
};
const muted: CSSProperties = { color: "var(--maroni-color-text-secondary)" };
const line = "1px solid var(--search-line)";
const css = {
  field: { position: "relative", display: "flex", alignItems: "center" },
  fieldIcon: {
    position: "absolute",
    left: "14px",
    width: "20px",
    height: "20px",
    pointerEvents: "none",
    ...muted,
  },
  // The field holds the focus as long as the palette is open. The caret and the highlighted
  // result show where the keyboard is, so it draws no focus ring around itself.
  input: {
    width: "100%",
    height: "48px",
    padding: "0 14px 0 44px",
    border: "none",
    borderRadius: "var(--search-radius)",
    background: "transparent",
    color: "inherit",
    fontFamily: "inherit",
    fontSize: "16px",
    outline: "none",
  },
  // Eight rows of 56px and the list's padding, or less on a short screen, whatever it shows.
  results: { height: "min(456px, 55svh)", borderTop: line },
  list: { height: "100%", margin: 0, padding: "4px 0", listStyle: "none", overflowY: "auto" },
  option: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    height: "56px",
    padding: "0 12px",
    borderRadius: "var(--search-radius)",
    cursor: "pointer",
    userSelect: "none",
  },
  visual: {
    display: "flex",
    flexShrink: 0,
    width: "36px",
    height: "36px",
    overflow: "hidden",
    borderRadius: "8px",
    outline: "1px solid var(--search-outline)",
    outlineOffset: "-1px",
    background: "var(--search-surface)",
  },
  thumbnail: { width: "100%", height: "100%", objectFit: "cover" },
  text: { display: "flex", flex: 1, flexDirection: "column", gap: "2px", minWidth: 0 },
  title: { fontSize: "14px", fontWeight: 600, lineHeight: 1.4, ...ellipsis },
  name: { marginLeft: "6px", fontWeight: 400, ...muted },
  detail: { fontSize: "13px", lineHeight: 1.4, ...ellipsis, ...muted },
  balance: {
    flexShrink: 0,
    maxWidth: "40%",
    fontSize: "14px",
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    ...ellipsis,
  },
  message: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    margin: 0,
    padding: "0 24px",
    fontSize: "14px",
    textAlign: "center",
    textWrap: "pretty",
    ...muted,
  },
  status: {
    minHeight: "34px",
    margin: 0,
    padding: "8px 12px 4px",
    borderTop: line,
    fontSize: "13px",
    lineHeight: 1.4,
    fontVariantNumeric: "tabular-nums",
    ...muted,
  },
} satisfies Record<string, CSSProperties>;

// Keeps the active option inside the list's scrolled area, without smooth scrolling: the
// highlight follows the keyboard at once.
const reveal = (list: HTMLElement | null, index: number) => {
  const option = list?.children[index];
  if (!list || !(option instanceof HTMLElement)) {
    return;
  }
  if (option.offsetTop < list.scrollTop) {
    list.scrollTop = option.offsetTop;
  } else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }
};

/**
 * A search over the wallet's tokens and NFTs, for the app's modal: a field that keeps the focus,
 * and the best matches under it as a listbox that the arrow keys move through. It reads what the
 * wallet already holds in its query cache and sends nothing over the network.
 */
export const AssetSearchPalette = ({
  accountPkh,
  renderTokenIcon,
  onChoose,
  initialQuery = "",
}: AssetSearchPaletteProps) => {
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState(initialQuery);
  const [activeIndex, setActiveIndex] = useState(0);
  const { onClose } = useDynamicModalContext();
  const getToken = useGetToken();
  const accounts = useAllAccounts();
  const { total, matches } = useAssetSearch(query, {
    accountPkh,
    limit: ASSET_SEARCH_RESULT_LIMIT,
  });

  const results = matches.slice(0, ASSET_SEARCH_RESULT_LIMIT).flatMap(({ asset }): Result[] => {
    const token = getToken(asset.contract, asset.tokenId);
    return token
      ? [{ key: asset.key, owner: asset.accountPkh, asset: { ...token, balance: asset.balance } }]
      : [];
  });
  const active = Math.min(activeIndex, results.length - 1);
  const optionId = (index: number) => `${id}-option-${index}`;
  const ownerLabel = (owner: RawPkh) =>
    accountPkh === undefined && accounts.length > 1
      ? accounts.find(account => account.address.pkh === owner)?.label
      : undefined;
  const isQueryEmpty = query.trim() === "";

  const choose = (result: Result | undefined) => {
    if (result) {
      onClose();
      onChoose({ owner: result.owner, asset: result.asset });
    }
  };

  const moveTo = (index: number) => {
    setActiveIndex(index);
    reveal(listRef.current, index);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (isAssetSearchShortcut(event)) {
      // The shortcut that opened the palette closes it again.
      event.preventDefault();
      onClose();
      return;
    }
    const last = results.length - 1;
    switch (event.key) {
      case "ArrowDown":
        moveTo(Math.min(active + 1, last));
        break;
      case "ArrowUp":
        moveTo(Math.max(active - 1, 0));
        break;
      case "Home":
        moveTo(0);
        break;
      case "End":
        moveTo(last);
        break;
      case "Enter":
        choose(results[active]);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <ModalContent aria-label={ASSET_SEARCH_LABEL}>
      <div style={css.field}>
        <SearchIcon style={css.fieldIcon} />
        <input
          style={css.input}
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          aria-autocomplete="list"
          aria-controls={results.length > 0 ? `${id}-results` : undefined}
          aria-expanded={results.length > 0}
          aria-label={ASSET_SEARCH_LABEL}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="go"
          onChange={event => {
            setQuery(event.target.value);
            setActiveIndex(0);
            if (listRef.current) {
              listRef.current.scrollTop = 0;
            }
          }}
          onKeyDown={onKeyDown}
          placeholder={ASSET_SEARCH_LABEL}
          role="combobox"
          spellCheck={false}
          type="text"
          value={query}
          data-1p-ignore
          data-lpignore="true"
        />
      </div>
      <div style={css.results}>
        {results.length > 0 ? (
          <ul
            ref={listRef}
            id={`${id}-results`}
            style={css.list}
            aria-label="Tokens and NFTs"
            role="listbox"
          >
            {results.map((result, index) => (
              <ResultOption
                key={result.key}
                id={optionId(index)}
                isActive={index === active}
                onChoose={() => choose(result)}
                onPoint={() => setActiveIndex(index)}
                ownerLabel={ownerLabel(result.owner)}
                renderTokenIcon={renderTokenIcon}
                result={result}
              />
            ))}
          </ul>
        ) : (
          <p style={css.message}>
            {isQueryEmpty ? "No tokens or NFTs yet." : `Nothing found for “${query.trim()}”.`}
          </p>
        )}
      </div>
      <p style={css.status} aria-live="polite">
        {statusText(query, results.length, total)}
      </p>
    </ModalContent>
  );
};

const ResultOption = ({
  id,
  result: { asset },
  ownerLabel,
  isActive,
  renderTokenIcon,
  onChoose,
  onPoint,
}: {
  id: string;
  result: Result;
  /** Set when the wallet has more than one account. */
  ownerLabel: string | undefined;
  isActive: boolean;
  renderTokenIcon: (contract: RawPkh) => ReactNode;
  onChoose: () => void;
  onPoint: () => void;
}) => {
  const isNFT = asset.type === "nft";
  // For an NFT, the contract's alias is the name of its collection.
  const collection =
    asset.contractAlias !== undefined && asset.contractAlias !== ""
      ? asset.contractAlias
      : formatPkh(asset.contract);
  const detail = ownerLabel === undefined ? collection : `${collection} · ${ownerLabel}`;

  return (
    <li
      id={id}
      style={isActive ? { ...css.option, background: "var(--search-active)" } : css.option}
      aria-selected={isActive}
      onClick={onChoose}
      onMouseMove={isActive ? undefined : onPoint}
      role="option"
    >
      <span style={isNFT ? css.visual : { ...css.visual, borderRadius: "9999px" }}>
        {isNFT ? (
          <img style={css.thumbnail} alt="" src={getIPFSurl(thumbnailUri(asset))} />
        ) : (
          renderTokenIcon(asset.contract)
        )}
      </span>
      <span style={css.text}>
        <span style={css.title}>
          {isNFT ? (
            tokenNameSafe(asset)
          ) : (
            <>
              {tokenSymbolSafe(asset)}
              <span style={css.name}>{tokenNameSafe(asset)}</span>
            </>
          )}
        </span>
        <span style={css.detail}>{detail}</span>
      </span>
      <span style={css.balance}>
        {tokenPrettyAmount(asset.balance, asset, { showSymbol: false })}
      </span>
    </li>
  );
};

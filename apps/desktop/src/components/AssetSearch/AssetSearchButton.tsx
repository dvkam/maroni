import { ASSET_SEARCH_LABEL, assetSearchShortcut } from "@maroni/components";
import { IconButton, SearchIcon, Tooltip } from "@maroni/components/ui";

import { useOpenAssetSearch } from "./useOpenAssetSearch";

/** Opens the asset search from a page's top bar, beside its other round buttons. */
export const AssetSearchButton = () => {
  const openAssetSearch = useOpenAssetSearch();
  const shortcut = assetSearchShortcut();

  return (
    <Tooltip label={`${ASSET_SEARCH_LABEL} (${shortcut.label})`}>
      <IconButton
        width="48px"
        marginRight="12px"
        padding="0"
        aria-keyshortcuts={shortcut.ariaKeyShortcuts}
        aria-label={ASSET_SEARCH_LABEL}
        icon=<SearchIcon width="20px" height="20px" />
        onClick={() => openAssetSearch()}
        variant="circle"
      />
    </Tooltip>
  );
};

import { ASSET_SEARCH_LABEL, assetSearchShortcut } from "@maroni/components";
import { Button, SearchIcon, Text, Tooltip } from "@maroni/components/ui";

import { useOpenAssetSearch } from "./useOpenAssetSearch";
import { useColor } from "../../styles/useColor";

/** Opens the asset search: the way in on a touch screen, and a reminder of the shortcut. */
export const AssetSearchButton = () => {
  const color = useColor();
  const openAssetSearch = useOpenAssetSearch();
  const shortcut = assetSearchShortcut();

  return (
    <Tooltip label={`${ASSET_SEARCH_LABEL} (${shortcut.label})`}>
      <Button
        // Tall enough for a finger. The style has no background, so it looks no bigger.
        minWidth="44px"
        height="44px"
        aria-keyshortcuts={shortcut.ariaKeyShortcuts}
        aria-label={ASSET_SEARCH_LABEL}
        onClick={() => openAssetSearch()}
        size="sm"
        variant="auxiliary"
      >
        <SearchIcon width="18px" height="18px" color={color("400")} />
        <Text color={color("600")} fontWeight="600" size="sm">
          Search
        </Text>
      </Button>
    </Tooltip>
  );
};

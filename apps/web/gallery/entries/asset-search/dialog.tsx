import { useEffect, useRef } from "react";

import { useOpenAssetSearch } from "../../../src/components/AssetSearch/useOpenAssetSearch";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";
import { tokens } from "../tokens/list";

// Opens the search as its button and its shortcut do.
const OpenedSearch = () => {
  const openAssetSearch = useOpenAssetSearch();
  const isOpened = useRef(false);
  useEffect(() => {
    if (!isOpened.current) {
      isOpened.current = true;
      void openAssetSearch();
    }
  }, [openAssetSearch]);
  return null;
};

export default defineEntry({
  opens: "page",
  cataloged: true,
  states: {
    "no-assets": {
      texts: ["Search tokens and NFTs"],
      setup: addFixtureWallet,
      render: () => <OpenedSearch />,
    },
    "twelve-tokens": {
      texts: ["Token 0"],
      setup: tokens(12),
      render: () => <OpenedSearch />,
    },
  },
});

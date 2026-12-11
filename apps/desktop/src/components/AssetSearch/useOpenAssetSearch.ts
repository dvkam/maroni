import { useAssetSearchOpener } from "@maroni/components";

// The dialog is loaded when the search first opens.
const loadAssetSearchDialog = async () => (await import("./AssetSearchDialog")).AssetSearchDialog;

/** Opens the asset search over the wallet, unless another dialog is open. */
export const useOpenAssetSearch = () => useAssetSearchOpener(loadAssetSearchDialog);

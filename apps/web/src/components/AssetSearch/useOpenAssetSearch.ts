import { useAssetSearchOpener } from "@maroni/components";

// The dialog and the search are downloaded when the search first opens, not with the app.
const loadAssetSearchDialog = async () => (await import("./AssetSearchDialog")).AssetSearchDialog;

/** Opens the asset search over the wallet, unless another dialog is open. */
export const useOpenAssetSearch = () => useAssetSearchOpener(loadAssetSearchDialog);

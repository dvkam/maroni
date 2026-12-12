export {
  addTestAccount,
  addTestAccounts,
  describeOperationExamples,
  mockToast,
} from "./testFixtures";
export {
  type AppDispatch,
  makeStore,
  makePersistedStore,
  persistStore,
  type MaroniStore,
  type MaroniThunk,
  initializePersistence,
} from "./store";
export { MaroniStoreProvider, useMaroniStore } from "./storeContext";
export { type KeyValueStorage, type StorePersistor } from "./persistence/persistor";
export { StoreHydrationGate } from "./persistence/StoreHydrationGate";
export { webQueryCacheCodec } from "./persistence/queryCacheCodec";
export {
  PASSWORD_CHANGE_KEY,
  describeSecretsChange,
  watchStoredSecrets,
} from "./persistence/sharedSecrets";

export * from "./beacon";
export * from "./dappRequests";
export * from "./hooks";
export * from "./migrations";
export * from "./queries";
// Token and NFT search. How the text is prepared and scored stays private.
export {
  type AssetKind,
  type AssetSearch,
  type AssetSearchFilter,
  type AssetSearchHit,
  type AssetSearchIndex,
  type AssetSearchMatch,
  type AssetSearchResult,
  type SearchableAsset,
  buildAssetSearchIndex,
  toSearchableAsset,
  useAssetSearch,
} from "./search";
// What the Security panels of the apps say where both apps work alike.
export * from "./security";
export * from "./slices";
export * from "./thunks";
export * from "./walletConnect";
export * from "./utils";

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
  openDesktopPersistence,
} from "./store";
export { MaroniStoreProvider, useMaroniStore } from "./storeContext";
export {
  type KeyValueStorage,
  type PersistedRecordName,
  type PersistorState,
  type StorePersistor,
} from "./persistence/persistor";
export { StoreHydrationGate } from "./persistence/StoreHydrationGate";
export { makeQueryCacheCodec, webQueryCacheCodec } from "./persistence/queryCacheCodec";
// The desktop app's encrypted storage: its key, its records, and the conversion of the plain
// records of earlier versions.
export {
  type WrappedStorageKey,
  createStorageKey,
  unwrapStorageKey,
  wrapStorageKey,
} from "./persistence/storageKey";
export {
  DESKTOP_ACCOUNTS_KEY,
  DESKTOP_ROOT_KEY,
  type StoredDesktopWallet,
  readStoredDesktopWallet,
} from "./persistence/desktopLayout";
export {
  type ConversionResult,
  DesktopConversionError,
  convertEarlierWallet,
} from "./persistence/desktopConversion";
export {
  type SealedDesktopWallet,
  sealDesktopWallet,
  serializeStoreBackup,
  useDownloadStoreBackupFile,
} from "./hooks/desktopBackup";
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
// When an open wallet counts as idle, shared by every window of a browser.
export {
  IDLE_LOCK_MS,
  type IdleLockStorage,
  LAST_USE_KEY,
  SESSION_GENERATION_KEY,
  type SessionEnd,
  TAB_SESSION_KEY,
  endSessionInEveryTab,
  startSession,
  watchIdleLock,
} from "./session/idleLock";
export * from "./slices";
export * from "./thunks";
export * from "./walletConnect";
export * from "./utils";

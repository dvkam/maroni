import {
  MaroniStoreProvider,
  StoreHydrationGate,
  getUserNonce,
  initializePersistence,
} from "@maroni/state";
import { type PropsWithChildren } from "react";

import { clearPersistor, persistor } from "../utils/persistor";
import { clearQueryCacheOfLockedWallet } from "../utils/queryCache";
import { resumeTabSession } from "../utils/sessionExpiry";
import { connectPersistor, reportRestoreError, store } from "../utils/store";

export const ReduxStore = ({ children }: PropsWithChildren) => (
  <MaroniStoreProvider store={store}>
    <ReduxStoreContent>{children}</ReduxStoreContent>
  </MaroniStoreProvider>
);

const ReduxStoreContent = ({ children }: PropsWithChildren) => {
  // The key of an unlocked tab. Reading it is synchronous, so a locked wallet renders its
  // first screen without waiting for anything.
  const nonce = getUserNonce();

  if (!nonce) {
    clearPersistor();
    clearQueryCacheOfLockedWallet();
    return <>{children}</>;
  }
  if (!persistor) {
    // A reload or a restored tab: its session goes on only if the wallet was used in any tab
    // within the period and it was not locked meanwhile. Safe to call again on a later render.
    if (!resumeTabSession()) {
      return <>{children}</>;
    }
    const { persistor } = initializePersistence(store, nonce, undefined, reportRestoreError);
    connectPersistor(persistor);

    return (
      <StoreHydrationGate loading={null} persistor={persistor}>
        {children}
      </StoreHydrationGate>
    );
  }

  return (
    <StoreHydrationGate loading={null} persistor={persistor}>
      {children}
    </StoreHydrationGate>
  );
};

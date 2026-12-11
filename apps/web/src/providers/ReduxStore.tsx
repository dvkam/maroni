import { StoreHydrationGate, getUserNonce, initializePersistence } from "@maroni/state";
import { type PropsWithChildren } from "react";
import { Provider } from "react-redux";

import { clearPersistor, persistor, setupPersistor } from "../utils/persistor";
import { clearQueryCacheOfLockedWallet } from "../utils/queryCache";
import { restoreSessionExpiry } from "../utils/sessionExpiry";
import { reportRestoreError, store } from "../utils/store";

export const ReduxStore = ({ children }: PropsWithChildren) => (
  <Provider store={store}>
    <ReduxStoreContent>{children}</ReduxStoreContent>
  </Provider>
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
    if (!restoreSessionExpiry()) {
      return <>{children}</>;
    }
    const { persistor } = initializePersistence(store, nonce, undefined, reportRestoreError);
    setupPersistor(persistor);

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

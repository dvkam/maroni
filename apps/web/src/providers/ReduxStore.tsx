import { getOrCreateUserNonce, initializePersistence } from "@maroni/state";
import { type PropsWithChildren } from "react";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";

import { clearPersistor, persistor, setupPersistor } from "../utils/persistor";
import { clearQueryCacheOfLockedWallet } from "../utils/queryCache";
import { restoreSessionExpiry } from "../utils/sessionExpiry";
import { store } from "../utils/store";

export const ReduxStore = ({ children }: PropsWithChildren) => (
  <Provider store={store}>
    <ReduxStoreContent>{children}</ReduxStoreContent>
  </Provider>
);

const ReduxStoreContent = ({ children }: PropsWithChildren) => {
  const nonce = getOrCreateUserNonce();

  if (!nonce) {
    clearPersistor();
    clearQueryCacheOfLockedWallet();
    return <>{children}</>;
  }
  if (!persistor) {
    if (!restoreSessionExpiry()) {
      return <>{children}</>;
    }
    const { persistor } = initializePersistence(store, nonce);
    setupPersistor(persistor);

    return (
      <PersistGate loading={null} persistor={persistor}>
        {children}
      </PersistGate>
    );
  }

  return (
    <PersistGate loading={null} persistor={persistor}>
      {children}
    </PersistGate>
  );
};

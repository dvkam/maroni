import AsyncStorage from "@react-native-async-storage/async-storage";
import { createKeyValueAttemptStorage } from "@maroni/crypto";
import { configurePasswordAttemptStorage, makePersistedStore, persistStore } from "@maroni/state";

// The count of wrong passwords is kept on the device, so that restarting the app does not
// clear a lock.
configurePasswordAttemptStorage(createKeyValueAttemptStorage(AsyncStorage));

// The persistor reads the stored state into the store; until it has, `bootstrapped` stays
// false and the StoreHydrationGate in app/_layout.tsx keeps showing its loader.
const store = makePersistedStore(AsyncStorage);
export const persistor = persistStore(store);

export default store;

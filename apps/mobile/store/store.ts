import AsyncStorage from "@react-native-async-storage/async-storage";
import { makePersistedStore, persistStore } from "@maroni/state";

// The persistor reads the stored state into the store; until it has, `bootstrapped` stays
// false and the StoreHydrationGate in app/_layout.tsx keeps showing its loader.
const store = makePersistedStore(AsyncStorage);
export const persistor = persistStore(store);

export default store;

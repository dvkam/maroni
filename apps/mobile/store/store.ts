import AsyncStorage from "@react-native-async-storage/async-storage";
import { makePersistedStore } from "@maroni/state";
import { persistStore } from "redux-persist";

// The persisted reducers register with the persistor and report REHYDRATE; without them
// `bootstrapped` never turns true and the PersistGate in app/_layout.tsx never opens.
const store = makePersistedStore(AsyncStorage);
export const persistor = persistStore(store);

export default store;

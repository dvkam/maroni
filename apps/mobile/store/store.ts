import { makeStore } from "@umami/state";
import { persistStore } from "redux-persist";

const store = makeStore();
export const persistor = persistStore(store);

export default store;

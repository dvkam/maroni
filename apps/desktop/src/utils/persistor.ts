import { persistStore } from "@maroni/state";

import { store } from "./store";

export const persistor = persistStore(store);

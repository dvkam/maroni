import { type StorePersistor } from "@maroni/state";

export let persistor: StorePersistor | null = null;

export const setupPersistor = (persistorVal: StorePersistor | null) => {
  if (persistorVal) {
    persistor = persistorVal;
  }
};

export const clearPersistor = () => {
  persistor = null;
};

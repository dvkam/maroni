import { type PropsWithChildren, createContext, useContext } from "react";

import { type MaroniStore } from "./store";

const StoreContext = createContext<MaroniStore | null>(null);

/** Makes a store available to `useAppSelector` and `useAppDispatch` below it. */
export const MaroniStoreProvider = ({
  store,
  children,
}: PropsWithChildren<{ store: MaroniStore }>) => (
  <StoreContext value={store}>{children}</StoreContext>
);

export const useMaroniStore = (): MaroniStore => {
  const store = useContext(StoreContext);
  if (store === null) {
    throw new Error("No store found. Wrap the component tree in a MaroniStoreProvider.");
  }
  return store;
};

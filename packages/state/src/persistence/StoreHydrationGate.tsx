import { type PropsWithChildren, type ReactNode, useSyncExternalStore } from "react";

import { type StorePersistor } from "./persistor";

type StoreHydrationGateProps = PropsWithChildren<{
  persistor: Pick<StorePersistor, "getState" | "subscribe">;
  /** Shown until the stored state has been read. */
  loading?: ReactNode;
}>;

/** Renders its children once the persistor has finished reading the stored state. */
export const StoreHydrationGate = ({
  persistor,
  loading = null,
  children,
}: StoreHydrationGateProps) => {
  const bootstrapped = useSyncExternalStore(
    persistor.subscribe,
    () => persistor.getState().bootstrapped
  );

  return <>{bootstrapped ? children : loading}</>;
};

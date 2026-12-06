import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClientProvider } from "@tanstack/react-query";
import { attachQueryPersistence, makeQueryClient } from "@maroni/state";
import { type PropsWithChildren, useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";

export const queryClient = makeQueryClient();

const persistence = attachQueryPersistence(queryClient, {
  storage: AsyncStorage,
});

// Non-blocking async hydration from AsyncStorage so cached balances paint
// immediately without adding synchronous work on app boot.
void persistence.hydrate();

export const ReactQueryProvider = ({ children }: PropsWithChildren) => {
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      if (nextState === "background" || nextState === "inactive") {
        void persistence.persistNow();
      }
    });
    return () => {
      subscription.remove();
    };
  }, []);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
};

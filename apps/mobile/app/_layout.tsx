import { MaroniStoreProvider, StoreHydrationGate } from "@maroni/state";
import { type Toast, ToastProvider } from "@maroni/utils";
import { SplashScreen, Stack } from "expo-router";
import { useEffect } from "react";

import { PersistorLoader } from "../components/PersistorLoader";
import { AuthProvider, ReactQueryProvider } from "../providers";
import { ModalProvider } from "../providers/ModalProvider";
import { persistor, store } from "../store";

export default function RootLayout() {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  return (
    <MaroniStoreProvider store={store}>
      <StoreHydrationGate loading=<PersistorLoader /> persistor={persistor}>
        <ToastProvider toast={{} as Toast}>
          <ReactQueryProvider>
            <ModalProvider>
              <AuthProvider>
                <Stack screenOptions={{ headerShown: false, gestureEnabled: false }}>
                  <Stack.Screen name="index" />
                  <Stack.Screen name="(auth)" />
                </Stack>
              </AuthProvider>
            </ModalProvider>
          </ReactQueryProvider>
        </ToastProvider>
      </StoreHydrationGate>
    </MaroniStoreProvider>
  );
}

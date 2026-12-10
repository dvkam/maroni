import { Buffer } from "buffer";
import { StrictMode } from "react";

import { registerRootComponent } from "expo";
import { ExpoRoot } from "expo-router";
import "react-native-get-random-values";

global.Buffer = Buffer;
global.process = process;

// Must be exported or Fast Refresh won't update the context
export function App() {
  const ctx = require.context("./app");
  return (
    <StrictMode>
      <ExpoRoot context={ctx} />
    </StrictMode>
  );
}

registerRootComponent(App);

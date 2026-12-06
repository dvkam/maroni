// Global setup that runs before any imports
import { webcrypto } from "crypto";
import { TextDecoder, TextEncoder } from "node:util";

import { mockLocalStorage } from "@maroni/test-utils";

// Set up TextEncoder/TextDecoder globally before any modules are imported
Object.defineProperties(global, {
  fetch: { value: vi.fn(), writable: true, configurable: true },
  crypto: { value: webcrypto, writable: true },
  TextDecoder: { value: TextDecoder, writable: true },
  TextEncoder: { value: TextEncoder, writable: true },
});

mockLocalStorage();

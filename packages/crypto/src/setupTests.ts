import { webcrypto } from "crypto";
import { TextDecoder, TextEncoder } from "util";

import { mockLocalStorage } from "@umami/test-utils";

// Polyfill TextEncoder and TextDecoder for Node.js test environment
Object.defineProperties(global, {
  crypto: { value: webcrypto, writable: true },
  TextEncoder: { value: TextEncoder, writable: true },
  TextDecoder: { value: TextDecoder, writable: true },
});

beforeEach(() => mockLocalStorage());

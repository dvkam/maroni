import { webcrypto } from "crypto";
import { TextDecoder, TextEncoder } from "node:util";

// Set up polyfills before any modules are loaded
Object.defineProperties(global, {
  fetch: { value: jest.fn(), writable: true, configurable: true },
  crypto: { value: webcrypto, writable: true },
  TextDecoder: { value: TextDecoder, writable: true },
  TextEncoder: { value: TextEncoder, writable: true },
});

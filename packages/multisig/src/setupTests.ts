import { webcrypto } from "crypto";
import { TextDecoder, TextEncoder } from "node:util";

Object.defineProperties(global, {
  crypto: { value: webcrypto, writable: true },
  TextDecoder: { value: TextDecoder, writable: true },
  TextEncoder: { value: TextEncoder, writable: true },
  fetch: { value: vi.fn(), writable: true },
});

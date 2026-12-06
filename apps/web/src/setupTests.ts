import { webcrypto } from "crypto";
import { TextDecoder, TextEncoder } from "node:util";

import { mockLocalStorage, mockSessionStorage } from "@maroni/test-utils";

// Global setup that needs to run before any modules are imported
Object.defineProperties(global, {
  crypto: { value: webcrypto, writable: true },
  TextDecoder: { value: TextDecoder, writable: true },
  TextEncoder: { value: TextEncoder, writable: true },
  fetch: { value: vi.fn(), writable: true },
  scrollTo: { value: vi.fn(), writable: true },
  ...(typeof globalThis.PointerEvent === "undefined"
    ? { PointerEvent: { value: MouseEvent, writable: true } }
    : {}),
});

mockLocalStorage();
mockSessionStorage();

const MOCK_STORAGE_RESET = Symbol("mockStorageReset");

const installMockStorage = (key: "localStorage" | "sessionStorage") => {
  const existing = window[key] as (Storage & { [MOCK_STORAGE_RESET]?: () => void }) | undefined;
  if (existing && typeof existing[MOCK_STORAGE_RESET] === "function") {
    existing[MOCK_STORAGE_RESET]();
    return;
  }

  Object.defineProperty(window, key, {
    value: mockStorage(),
    configurable: true,
    writable: true,
  });
};

export const mockLocalStorage = () => {
  installMockStorage("localStorage");
};

export const mockSessionStorage = () => {
  installMockStorage("sessionStorage");
};

const mockStorage = () => {
  let store: { [key: string]: string } = {};

  const methods = {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      store = {};
    }),
    key: vi.fn((index: number) => Object.keys(store)[index] ?? null),
    get length() {
      return Object.keys(store).length;
    },
    [MOCK_STORAGE_RESET]: () => {
      store = {};
      methods.getItem.mockClear();
      methods.setItem.mockClear();
      methods.removeItem.mockClear();
      methods.clear.mockClear();
      methods.key.mockClear();
    },
  };

  return new Proxy(methods, {
    get(target, prop, receiver): unknown {
      if (prop in target) {
        const value: unknown = Reflect.get(target, prop, receiver);
        return value;
      }
      if (typeof prop === "string" && prop in store) {
        return store[prop];
      }
      return undefined;
    },
    ownKeys() {
      return Object.keys(store);
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop === "string" && prop in store) {
        return { configurable: true, enumerable: true, value: store[prop] };
      }
      return undefined;
    },
  });
};

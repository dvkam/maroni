export const mockLocalStorage = () => {
  Object.defineProperty(window, "localStorage", {
    value: mockStorage(),
  });
};

export const mockSessionStorage = () => {
  Object.defineProperty(window, "sessionStorage", {
    value: mockStorage(),
  });
};

const mockStorage = () => {
  let store: { [key: string]: string } = {};

  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value.toString();
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      store = {};
    }),
  };
};

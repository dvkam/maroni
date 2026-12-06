import "@testing-library/jest-dom/vitest";

import { mockToast } from "@maroni/state";
import { mockLocalStorage, mockSessionStorage } from "@maroni/test-utils";
import { type Mock } from "vitest";

(window as Window & { gtag?: (...args: unknown[]) => void }).gtag = vi.fn();

const writeText = vi.fn();

Object.assign(navigator, {
  clipboard: {
    writeText,
  },
});

const XMLHttpRequestMock = vi.fn(() => ({
  open: vi.fn(),
  send: vi.fn(),
  setRequestHeader: vi.fn(),
  readyState: 4,
  status: 200,
  responseText: "",
  onload: vi.fn(),
  onerror: vi.fn(),
  ontimeout: vi.fn(),
  upload: {
    onprogress: vi.fn(),
  },
}));

Object.defineProperties(XMLHttpRequestMock, {
  UNSENT: { value: 0 },
  OPENED: { value: 1 },
  HEADERS_RECEIVED: { value: 2 },
  LOADING: { value: 3 },
  DONE: { value: 4 },
});

XMLHttpRequestMock.prototype = {
  open: vi.fn(),
  send: vi.fn(),
  setRequestHeader: vi.fn(),
};

global.XMLHttpRequest = XMLHttpRequestMock as unknown as typeof XMLHttpRequest;

const mockIntersectionObserver = class MockIntersectionObserver {
  callback: Mock;
  options: Mock;
  observe: Mock;
  unobserve: Mock;
  disconnect: Mock;

  constructor(callback: Mock, options: Mock) {
    this.callback = callback;
    this.options = options;
    this.observe = vi.fn();
    this.unobserve = vi.fn();
    this.disconnect = vi.fn();
  }
};

vi.mock("./env", () => ({ IS_DEV: false, HOTJAR_SITE_ID: 5317317, SENTRY_DSN_KEY: "" }));

vi.doMock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useBreakpointValue: vi.fn(),
  useToast: () => mockToast,
  useColorMode: () => ({ colorMode: "light", toggleColorMode: vi.fn() }),
}));

vi.mock("@maroni/utils", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/utils")),
  useCustomToast: () => mockToast,
}));

vi.mock("./utils/persistor", () => ({
  persistor: { pause: vi.fn() },
  setupPersistor: vi.fn(),
}));

beforeEach(() => {
  mockLocalStorage();
  mockSessionStorage();

  Object.defineProperties(global, {
    IntersectionObserver: { value: mockIntersectionObserver, writable: true, configurable: true },
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

// TODO: fix act warnings
const originalError = console.error;
vi.spyOn(console, "error").mockImplementation((...args) => {
  // suppress act warnings temporarily
  if (
    typeof args[0] === "string" &&
    args[0].includes("Warning: An update to %s inside a test was not wrapped in act")
  ) {
    return;
  }
  originalError(...args);
});

vi.mock("@walletconnect/core", () => ({
  Core: vi.fn().mockImplementation(config => ({
    projectId: config.projectId,
  })),
}));
vi.mock("@reown/walletkit", () => ({
  WalletKit: vi.fn(),
}));
vi.mock("@walletconnect/utils", () => ({
  WalletConnect: vi.fn(),
}));

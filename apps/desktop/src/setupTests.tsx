import "@testing-library/jest-dom/vitest";

import { mockToast } from "@maroni/state";
import { mockLocalStorage } from "@maroni/test-utils";
import MockDate from "mockdate";
import { type Mock } from "vitest";

// TODO: enable it back when fixed Warning: The current testing environment is not configured to support act(...)
// failOnConsole();

MockDate.set("2023-03-27T14:15:09.760Z");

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

vi.mock("./env", () => ({ IS_DEV: false }));

class MockPointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  constructor(type: string, params: PointerEventInit = {}) {
    super(type, params);
    this.pointerId = params.pointerId ?? 1;
    this.pointerType = params.pointerType ?? "mouse";
    this.isPrimary = params.isPrimary ?? true;
  }
}

Object.defineProperties(global, {
  scrollTo: { value: vi.fn(), writable: true },
  ...(typeof globalThis.PointerEvent === "undefined"
    ? { PointerEvent: { value: MockPointerEvent, writable: true } }
    : {}),
});

beforeEach(() => {
  // Add missing browser APIs
  Object.defineProperties(global, {
    IntersectionObserver: { value: mockIntersectionObserver, writable: true, configurable: true },

    // taken from https://jestjs.io/docs/manual-mocks#mocking-methods-which-are-not-implemented-in-jsdom
    matchMedia: {
      value: vi.fn().mockImplementation(query => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(), // deprecated
        removeListener: vi.fn(), // deprecated
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
      writable: true,
    },
  });

  // Hack for testing HashRouter: clears URL between tests.
  window.location.hash = "";

  mockLocalStorage();
});

vi.doMock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useToast: () => mockToast,
}));

// https://github.com/chakra-ui/chakra-ui/issues/2684
vi.mock("@popperjs/core", () => ({
  createPopper: () => ({
    state: null,
    forceUpdate: () => {},
    destroy: () => {},
    setOptions: () => {},
  }),
}));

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

import "@testing-library/jest-dom/vitest";

if (typeof globalThis.PointerEvent === "undefined") {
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
  Object.defineProperty(globalThis, "PointerEvent", {
    value: MockPointerEvent,
    writable: true,
    configurable: true,
  });
}

const writeText = vi.fn();

Object.assign(navigator, {
  clipboard: {
    writeText,
  },
});

vi.mock("@walletconnect/core", () => ({
  Core: vi.fn().mockImplementation((config: { projectId?: string }) => ({
    projectId: config.projectId,
  })),
}));
vi.mock("@reown/walletkit", () => ({
  WalletKit: vi.fn(),
}));
vi.mock("@walletconnect/utils", () => ({
  WalletConnect: vi.fn(),
}));

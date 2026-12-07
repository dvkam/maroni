import { mockToast } from "@maroni/state";
import { mockLocalStorage } from "@maroni/test-utils";

beforeEach(() => {
  mockLocalStorage();
});

vi.mock("@maroni/components", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components")),
  useToast: () => Object.assign(mockToast, { isActive: vi.fn(() => false) }),
}));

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

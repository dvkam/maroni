import { mockToast } from "@umami/state";
import { mockLocalStorage } from "@umami/test-utils";

beforeEach(() => {
  mockLocalStorage();
});

vi.mock("@umami/components", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@umami/components")),
  useToast: () => Object.assign(mockToast, { isActive: vi.fn(() => false) }),
}));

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

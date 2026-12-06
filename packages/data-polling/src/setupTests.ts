import { mockToast } from "@umami/state";
import { mockLocalStorage } from "@umami/test-utils";

beforeEach(() => {
  mockLocalStorage();
});

vi.mock("@chakra-ui/react", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@chakra-ui/react")),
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

import { mockToast } from "@umami/state";
import { mockLocalStorage } from "@umami/test-utils";

beforeEach(() => {
  mockLocalStorage();
});

vi.mock("@chakra-ui/react", async () => ({
  ...await vi.importActual<typeof import("@chakra-ui/react")>("@chakra-ui/react"),
  useToast: () => mockToast,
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

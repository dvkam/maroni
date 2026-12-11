import { mockLocalStorage } from "@maroni/test-utils";

import { mockToast } from "./testUtils";

vi.mock("@maroni/utils", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/utils")),
  useCustomToast: () => mockToast,
}));

vi.mock("./beacon/WalletClient", () => ({
  WalletClient: {
    getPeers: vi.fn(),
    removePeer: vi.fn(),
    getPermissions: vi.fn().mockResolvedValue([]),
    removePermission: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@walletconnect/core", () => ({
  Core: vi.fn().mockImplementation((config: { projectId?: string }) => ({
    projectId: config.projectId,
  })),
}));

vi.mock("@reown/walletkit", () => {
  const mockOn = vi.fn();
  const mockOff = vi.fn();

  const mockWalletKit = {
    init: vi.fn().mockResolvedValue({
      core: {},
      metadata: {
        name: "Maroni Wallet",
        description: "Maroni Wallet with WalletConnect",
        url: "https://github.com/dvkam/maroni",
        icons: ["https://raw.githubusercontent.com/dvkam/maroni/main/assets/maroni-logo.png"],
      },
      on: mockOn,
      off: mockOff,
    }),
  };
  return {
    WalletKit: mockWalletKit,
  };
});

beforeEach(() => mockLocalStorage());

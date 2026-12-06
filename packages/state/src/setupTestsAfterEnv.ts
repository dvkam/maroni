import { mockLocalStorage } from "@umami/test-utils";

import { mockToast } from "./testUtils";

vi.mock("@umami/utils", async () => ({
  ...await vi.importActual<typeof import("@umami/utils")>("@umami/utils"),
  useCustomToast: () => mockToast,
}));

vi.mock("./beacon/WalletClient", () => ({
  WalletClient: {
    getPeers: vi.fn(),
    removePeer: vi.fn(),
  },
}));

vi.mock("@walletconnect/core", () => ({
  Core: vi.fn().mockImplementation(config => ({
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
        name: "Umami Wallet",
        description: "Umami Wallet with WalletConnect",
        url: "https://umamiwallet.com",
        icons: ["https://umamiwallet.com/assets/favicon-32-45gq0g6M.png"],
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

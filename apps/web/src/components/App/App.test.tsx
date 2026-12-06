import { mockImplicitAccount } from "@umami/core";
import { addTestAccount, makeStore } from "@umami/state";

import { App } from "./App";
import { render, screen } from "../../testUtils";

vi.mock("@chakra-ui/react", async () => ({
  ...await vi.importActual<typeof import("@chakra-ui/react")>("@chakra-ui/react"),
  useBreakpointValue: vi.fn(map => map["lg"]),
}));

vi.mock("@umami/state", async () => {
  const mockedEmitter = {
    removeAllListeners: vi.fn(),
  };
  return {
    ...await vi.importActual<typeof import("@umami/state")>("@umami/state"),
    walletKit: {
      core: {},
      metadata: {
        name: "Umami Wallet",
        description: "Umami Wallet with WalletConnect",
        url: "https://umamiwallet.com",
        icons: ["https://umamiwallet.com/assets/favicon-32-45gq0g6M.png"],
      },
      on: vi.fn().mockReturnValue(mockedEmitter),
    },
    createWalletKit: vi.fn(),
  };
});

describe("<App />", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders welcome screen for a new user", () => {
    render(<App />);

    expect(screen.getByTestId("welcome-view")).toBeVisible();
    expect(screen.queryByTestId("signed-in-layout")).not.toBeInTheDocument();
  });

  it("renders signed-in layout for an existing user", () => {
    const store = makeStore();
    addTestAccount(store, mockImplicitAccount(0));

    render(<App />, { store });

    expect(screen.getByTestId("signed-in-layout")).toBeVisible();
    expect(screen.queryByTestId("welcome-view")).not.toBeInTheDocument();
  });
});

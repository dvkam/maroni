import { type QueryClient } from "@tanstack/react-query";
import { type MaroniUi, installMaroniUi } from "@maroni/components";
import { mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  contactsActions,
  makeQueryClient,
  makeStore,
  networksActions,
  setAccountStatesData,
  walletKit,
} from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { App } from "./components/App/App";
import { Menu } from "./components/Menu/Menu";
import { preloadOnboardingModals } from "./components/Onboarding/OnboardOptions";
import { FormPage as SendTezFormPage } from "./components/SendFlow/Tez/FormPage";
import {
  act,
  render,
  renderInDrawer,
  renderInModal,
  screen,
  userEvent,
  waitFor,
} from "./testUtils";

vi.mock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useBreakpointValue: vi.fn(
    (map: Record<string, unknown>) => map["lg"] ?? map["md"] ?? map["base"]
  ),
}));

vi.mock("@maroni/state", async () => {
  const mockedEmitter = { removeAllListeners: vi.fn() };
  return {
    ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
    walletKit: {
      core: {},
      metadata: {
        name: "Umami Wallet",
        description: "Umami Wallet with WalletConnect",
        url: "https://umamiwallet.com",
        icons: ["https://umamiwallet.com/assets/favicon-32-45gq0g6M.png"],
      },
      on: vi.fn().mockReturnValue(mockedEmitter),
      off: vi.fn(),
      getActiveSessions: vi.fn().mockReturnValue({}),
      pair: vi.fn(),
    },
    createWalletKit: vi.fn(),
  };
});

const getMaroniApi = (): MaroniUi => {
  installMaroniUi(window);
  return (window as Window & { maroniApi?: MaroniUi }).maroniApi!;
};

const queryControlElement = (ui: MaroniUi, label: string): HTMLElement => {
  const control = ui.list().find(item => item.label === label);
  expect(control).toBeDefined();
  const selector = ui.target(control!.id);
  expect(selector).not.toBeNull();
  const element = document.querySelector<HTMLElement>(selector!);
  expect(element).not.toBeNull();
  return element!;
};

// These tests drive the whole app through renders that are new to this file, and none of them
// waits on a timer: their time is all CPU. The first takes under 1s locally but 2-4.5s on CI
// runners, so the 5s default fails it whenever a runner is busier than usual. The suite allows
// 15s per test (the last argument of this `describe`).
describe("Web UI regression baseline", () => {
  let store: MaroniStore;

  beforeAll(async () => {
    // Importing the modal modules is not enough: a React.lazy component still suspends on its
    // first render and shows its spinner for at least 300ms, which under CI load outlasted the
    // 1s that `findBy*` waits. Preloaded, the modals render on the click itself.
    await preloadOnboardingModals();
  });

  beforeEach(() => {
    store = makeStore();
    vi.mocked(walletKit.getActiveSessions).mockReturnValue({});
  });

  describe("Welcome screen & onboarding modals (with window.maroniApi)", () => {
    it("renders welcome screen and drives Import Wallet modal via window.maroniApi", async () => {
      const user = userEvent.setup();
      render(<App />, { store });

      expect(screen.getByTestId("welcome-view")).toBeVisible();
      expect(screen.getByText("Welcome to Maroni")).toBeVisible();
      expect(screen.getByText("A powerful Tezos wallet")).toBeVisible();

      const ui = getMaroniApi();
      const labels = ui.list().map(item => item.label);
      expect(labels).toEqual(
        expect.arrayContaining(["Create a new wallet", "I already have a wallet"])
      );
      expect(ui.target("invalid-control-id")).toBeNull();

      const importButton = queryControlElement(ui, "I already have a wallet");
      await user.click(importButton);

      expect(screen.getByText("Import wallet")).toBeVisible();
      expect(screen.getByRole("dialog")).toBeVisible();

      const modalLabels = ui.list().map(item => item.label);
      expect(modalLabels).toEqual(expect.arrayContaining(["Seed phrase", "Backup", "Secret key"]));

      await user.click(queryControlElement(ui, "Secret key"));
      await waitFor(() => {
        expect(screen.getByText(/Secret key/i, { selector: "label" })).toBeInTheDocument();
      });
    });

    it("opens SetupPassword modal when clicking Create a new wallet via window.maroniApi", async () => {
      const user = userEvent.setup();
      render(<App />, { store });

      const ui = getMaroniApi();
      await user.click(queryControlElement(ui, "Create a new wallet"));

      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeVisible();
      });
      expect(screen.getByText("Create password")).toBeVisible();
      expect(screen.getByRole("button", { name: "Create account" })).toBeDisabled();
    });
  });

  describe("Signed-in layout, navigation, modals, and drawers", () => {
    const account0 = mockMnemonicAccount(0, { label: "Primary Account" });
    const account1 = { ...mockImplicitAccount(1), label: "Secondary Account" };
    let queryClient: QueryClient;

    beforeAll(async () => {
      await import("./components/App/AuthenticatedApp");
    });

    beforeEach(() => {
      queryClient = makeQueryClient();
      addTestAccount(store, account0);
      addTestAccount(store, account1);
      store.dispatch(accountsActions.setCurrent(account0.address.pkh));
      store.dispatch(accountsActions.setDefaultAccount());
      store.dispatch(accountsActions.setAlerts({ key: "isExtensionsWarningShown", value: true }));
      store.dispatch(accountsActions.setAlerts({ key: "isSocialLoginWarningShown", value: true }));
      setAccountStatesData(queryClient, MAINNET, [
        {
          address: account0.address.pkh,
          balance: 15_000_000,
          delegate: null,
          stakedBalance: 0,
          unstakedBalance: 0,
          rollupBonds: 0,
          smartRollupBonds: 0,
        },
      ]);
    });

    it("renders signed-in shell with navbar tabs, account card, and switches accounts via AccountSelectorModal", async () => {
      const user = userEvent.setup();
      await act(async () => {
        render(<App />, { store, queryClient });
        await import("./components/App/AuthenticatedApp");
      });

      expect(await screen.findByTestId("signed-in-layout")).toBeVisible();
      expect(screen.getByRole("tab", { name: "Tokens" })).toBeVisible();
      expect(screen.getByRole("tab", { name: "NFTs" })).toBeVisible();
      expect(screen.getByRole("tab", { name: "Earn" })).toBeVisible();
      expect(screen.getByRole("tab", { name: "Activity" })).toBeVisible();
      expect(screen.getByTestId("account-buttons")).toBeVisible();

      const ui = getMaroniApi();
      await user.click(queryControlElement(ui, "Account Selector"));

      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeVisible();
      });

      const targetLabel = `Account: ${account1.label} (${account1.address.pkh})`;
      await user.click(queryControlElement(ui, targetLabel));

      await waitFor(() => {
        expect(store.getState().accounts.current).toBe(account1.address.pkh);
      });
    });

    it("opens Receive modal from AccountButtons and displays current account address", async () => {
      const user = userEvent.setup();
      await act(async () => {
        render(<App />, { store, queryClient });
        await import("./components/App/AuthenticatedApp");
      });

      expect(await screen.findByTestId("signed-in-layout")).toBeVisible();
      const ui = getMaroniApi();
      await user.click(queryControlElement(ui, "Receive"));

      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeVisible();
      });
      expect(screen.getByText(account0.address.pkh)).toBeVisible();
    });

    it("drives Menu drawer -> Network menu -> Add new network form validation via window.maroniApi", async () => {
      const user = userEvent.setup();
      await act(async () => {
        render(<App />, { store, queryClient });
        await import("./components/App/AuthenticatedApp");
      });

      expect(await screen.findByTestId("signed-in-layout")).toBeVisible();
      const ui = getMaroniApi();
      await user.click(queryControlElement(ui, "Open menu"));

      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Network" })).toBeVisible();
      });

      await user.click(queryControlElement(ui, "Network"));

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Network" })).toBeVisible();
      });

      // Switch selected network radio to the second available network
      const availableNetworks = store.getState().networks.available;
      const secondaryNetwork = availableNetworks[1]!;
      const secondaryRadio = screen
        .getByTestId(`network-${secondaryNetwork.name}`)
        .querySelector("input");
      expect(secondaryRadio).not.toBeNull();
      await user.click(secondaryRadio!);
      expect(store.getState().networks.current.name).toBe(secondaryNetwork.name);

      // Navigate to Add new network form
      await user.click(queryControlElement(ui, "Add new"));

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Add network" })).toBeVisible();
      });

      const submitBtn = screen.getByRole("button", { name: "Add network" });
      expect(submitBtn).toBeDisabled();

      // Trigger validation error on invalid RPC URL
      const rpcInput = screen.getByLabelText("RPC URL");
      await user.type(rpcInput, "not-a-url");
      await user.tab();

      await waitFor(() => {
        expect(screen.getByText("Enter a valid RPC URL")).toBeVisible();
      });
      expect(store.getState().networks.available).toHaveLength(availableNetworks.length);

      // Reset network selection back to primary network via store dispatch check
      act(() => {
        store.dispatch(networksActions.setCurrent(availableNetworks[0]!));
      });
      expect(store.getState().networks.current.name).toBe(availableNetworks[0]!.name);
    });

    it("drives Address Book menu and opens Add contact modal from drawer", async () => {
      const user = userEvent.setup();
      await renderInDrawer(<Menu onWalletConnect={vi.fn().mockResolvedValue(undefined)} />, store);

      const ui = getMaroniApi();
      await user.click(queryControlElement(ui, "Address book"));

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Address book" })).toBeVisible();
      });

      await user.click(queryControlElement(ui, "Add contact"));

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Add contact" })).toBeVisible();
      });

      const contactAddress = mockImplicitAccount(9).address.pkh;
      await user.type(screen.getByLabelText("Name"), "Alice");
      await user.type(screen.getByLabelText("Address"), contactAddress);
      await user.tab();

      const addButton = screen.getByRole("button", { name: "Add to address book" });
      await waitFor(() => expect(addButton).toBeEnabled());
      await user.click(addButton);

      await waitFor(() => {
        expect(store.getState().contacts[contactAddress]?.name).toBe("Alice");
      });

      // Cleanup check
      act(() => {
        store.dispatch(contactsActions.remove(contactAddress));
      });
      expect(store.getState().contacts[contactAddress]).toBeUndefined();
    });

    it("validates Send Tez form fields inside modal", async () => {
      const user = userEvent.setup();
      await renderInModal(<SendTezFormPage sender={account0} />, store, undefined, queryClient);

      await waitFor(() => {
        expect(screen.getByTestId("available-balance")).toBeVisible();
      });
      expect(screen.getByRole("heading", { name: "Send" })).toBeInTheDocument();

      const previewButton = screen.getByRole("button", { name: "Preview" });
      expect(previewButton).toBeDisabled();

      const amountInput = screen.getByLabelText("Amount");
      await user.type(amountInput, "0");
      await user.clear(amountInput);
      await user.tab();

      await waitFor(() => {
        expect(screen.getByTestId("amount-error")).toHaveTextContent("Amount is required");
      });
    });
  });
}, 15_000);

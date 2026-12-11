import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { mockImplicitAccount, mockMnemonicAccount, mockSocialAccount } from "@maroni/core";
import {
  type MaroniStore,
  MaroniStoreProvider,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
  setAccountStatesData,
} from "@maroni/state";
import { MAINNET } from "@maroni/tezos";
import { ToastProvider } from "@maroni/utils";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { type ReactNode } from "react";
import { Text, TouchableOpacity, View } from "react-native";

import { FormPage as SendTezFormPage } from "./components/SendFlow/Tez/FormPage";
import { ModalProvider, useModal } from "./providers/ModalProvider";
import { Home } from "./screens/Home/Home";
import { Onboarding } from "./screens/Onboarding/Onboarding";

const mockAuthHandlers = {
  onGoogleLogin: vi.fn().mockResolvedValue(undefined),
  onFacebookLogin: vi.fn().mockResolvedValue(undefined),
  onXLogin: vi.fn().mockResolvedValue(undefined),
  onRedditLogin: vi.fn().mockResolvedValue(undefined),
  onAppleLogin: vi.fn().mockResolvedValue(undefined),
  logout: vi.fn().mockResolvedValue(undefined),
};

vi.mock("./services/auth", () => ({
  useOnboardingAuth: () => mockAuthHandlers,
}));

vi.mock("./assets/images", () => ({
  images: {
    tezos: 1,
    google: 2,
    facebook: 3,
    twitter: 4,
    reddit: 5,
    apple: 6,
  },
}));

vi.mock("./components/SendFlow/Tez/SignPage", () => ({
  SignPage: () => <Text>Sign Transaction</Text>,
}));

const MobileProviders = ({
  store,
  queryClient = makeQueryClient(),
  children,
}: {
  store: MaroniStore;
  queryClient?: QueryClient;
  children: ReactNode;
}) => (
  <ToastProvider toast={() => undefined}>
    <QueryClientProvider client={queryClient}>
      <MaroniStoreProvider store={store}>
        <ModalProvider>{children}</ModalProvider>
      </MaroniStoreProvider>
    </QueryClientProvider>
  </ToastProvider>
);

const ModalHarness = () => {
  const { showModal, hideModal } = useModal();

  return (
    <View>
      <TouchableOpacity
        onPress={() =>
          showModal(
            <View>
              <Text>Regression Sheet Content</Text>
              <TouchableOpacity onPress={hideModal} testID="close-sheet-btn">
                <Text>Dismiss Sheet</Text>
              </TouchableOpacity>
            </View>
          )
        }
        testID="open-sheet-btn"
      >
        <Text>Open Sheet</Text>
      </TouchableOpacity>
    </View>
  );
};

describe("Mobile React Native Testing Library UI regression baseline", () => {
  let store: MaroniStore;
  let queryClient: QueryClient;
  const account0 = mockMnemonicAccount(0, { label: "Mobile Primary" });
  const recipientAccount = mockImplicitAccount(5);

  beforeEach(() => {
    vi.clearAllMocks();
    store = makeStore();
    queryClient = makeQueryClient();
    addTestAccount(store, account0);
    store.dispatch(accountsActions.setCurrent(account0.address.pkh));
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

  describe("Onboarding screen", () => {
    it("renders onboarding actions, navigates to import-wallet, and opens terms/privacy", async () => {
      const push = vi.fn();
      vi.mocked(useRouter).mockReturnValue({
        push,
        replace: vi.fn(),
        back: vi.fn(),
      } as unknown as ReturnType<typeof useRouter>);

      const { getByText } = await render(<Onboarding />);

      expect(getByText("Continue with:")).toBeTruthy();
      expect(getByText("Create a new wallet")).toBeTruthy();
      expect(getByText("I already have a wallet")).toBeTruthy();

      await fireEvent.press(getByText("I already have a wallet"));
      expect(push).toHaveBeenCalledWith("/import-wallet");

      await fireEvent.press(getByText("Terms of Use"));
      await waitFor(() => {
        expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
          "https://umamiwallet.com/tos.html"
        );
      });

      await fireEvent.press(getByText("Privacy Policy"));
      await waitFor(() => {
        expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
          "https://umamiwallet.com/privacypolicy.html"
        );
      });
    });
  });

  describe("ModalProvider & sheets", () => {
    it("opens and closes sheet content through ModalProvider", async () => {
      const { getByTestId, getByText, queryByText } = await render(
        <ModalProvider>
          <ModalHarness />
        </ModalProvider>
      );

      expect(queryByText("Regression Sheet Content")).toBeNull();

      await fireEvent.press(getByTestId("open-sheet-btn"));
      expect(getByText("Regression Sheet Content")).toBeTruthy();
      expect(getByTestId("modal-sheet")).toBeTruthy();

      await fireEvent.press(getByTestId("close-sheet-btn"));
      await waitFor(() => {
        expect(queryByText("Regression Sheet Content")).toBeNull();
      });

      // Re-open and dismiss via dialog backdrop onOpenChange(false)
      await fireEvent.press(getByTestId("open-sheet-btn"));
      expect(getByTestId("modal-dialog")).toBeTruthy();
      await fireEvent(getByTestId("modal-dialog"), "dismiss");
      await waitFor(() => {
        expect(queryByText("Regression Sheet Content")).toBeNull();
      });
    });

    it("throws when useModal is called outside ModalProvider", async () => {
      const Orphan = () => {
        useModal();
        return null;
      };

      await expect(render(<Orphan />)).rejects.toThrow(
        "useModal must be used within a ModalProvider"
      );
    });
  });

  describe("Home screen & Send modal sheet", () => {
    it("renders account balance, toggles network switch, logs out, and opens Send Tez sheet", async () => {
      const { getByText, getByTestId } = await render(
        <MobileProviders queryClient={queryClient} store={store}>
          <Home />
        </MobileProviders>
      );

      expect(getByText("Welcome to the Home Screen!")).toBeTruthy();
      expect(getByText("Label: Mobile Primary")).toBeTruthy();
      expect(getByText(`Address: ${account0.address.pkh}`)).toBeTruthy();
      expect(getByText("Current network: mainnet")).toBeTruthy();
      expect(getByText("Buy")).toBeTruthy();
      expect(getByText("Swap")).toBeTruthy();
      expect(getByText("Receive")).toBeTruthy();
      expect(getByText("Send")).toBeTruthy();

      // Toggle network switch from mainnet -> shadownet
      await fireEvent.press(getByTestId("network-switch"));
      await waitFor(() => {
        expect(store.getState().networks.current.name).toBe("shadownet");
      });
      expect(getByText("Current network: shadownet")).toBeTruthy();

      // Toggle back to mainnet by pressing the label
      await fireEvent.press(getByText("Current network"));
      await waitFor(() => {
        expect(store.getState().networks.current.name).toBe("mainnet");
      });

      // Open Send Tez form inside ModalProvider sheet
      await fireEvent.press(getByText("Send"));
      await waitFor(() => {
        expect(getByText("Available Balance")).toBeTruthy();
        expect(getByTestId("modal-sheet")).toBeTruthy();
      });

      // Logout triggers auth handler
      await fireEvent.press(getByText("Logout"));
      await waitFor(() => {
        expect(mockAuthHandlers.logout).toHaveBeenCalledWith(undefined);
      });
    });

    it("passes social provider idp on Logout for social accounts", async () => {
      const socialStore = makeStore();
      const socialAccount = mockSocialAccount(0, "Google Account");
      addTestAccount(socialStore, socialAccount);
      socialStore.dispatch(accountsActions.setCurrent(socialAccount.address.pkh));

      const { getByText } = await render(
        <MobileProviders store={socialStore}>
          <Home />
        </MobileProviders>
      );

      await fireEvent.press(getByText("Logout"));
      await waitFor(() => {
        expect(mockAuthHandlers.logout).toHaveBeenCalledWith(socialAccount.idp);
      });
    });
  });

  describe("Send Tez flow form", () => {
    it("displays available balance, validates required fields, and normalizes decimal commas", async () => {
      const { getByPlaceholderText, getByText, getByTestId, queryByTestId } = await render(
        <MobileProviders queryClient={queryClient} store={store}>
          <SendTezFormPage sender={account0} />
        </MobileProviders>
      );

      expect(getByText("Available Balance")).toBeTruthy();
      expect(getByTestId("available-balance")).toBeTruthy();

      const amountInput = getByPlaceholderText("0.000000");
      const recipientInput = getByPlaceholderText("tz1...");

      // Submit empty form to trigger validation errors
      await fireEvent.press(getByText("Preview"));

      await waitFor(() => {
        expect(getByTestId("amount-error")).toBeTruthy();
        expect(getByTestId("recipient-error")).toBeTruthy();
      });
      expect(getByText("Amount is required")).toBeTruthy();
      expect(getByText("Recipient is required")).toBeTruthy();

      // Rejects amounts exceeding TEZ_DECIMALS precision
      await fireEvent.changeText(amountInput, "1.1234567");
      await fireEvent(amountInput, "blur");
      await waitFor(() => {
        expect(getByTestId("amount-error")).toBeTruthy();
      });

      // Enter comma decimal + valid recipient
      await fireEvent.changeText(amountInput, "1,25");
      expect(amountInput.props["value"]).toBe("1.25");

      await fireEvent.changeText(recipientInput, recipientAccount.address.pkh);
      expect(recipientInput.props["value"]).toBe(recipientAccount.address.pkh);

      // Errors clear once fields are populated and re-validated
      await fireEvent(amountInput, "blur");
      await fireEvent(recipientInput, "blur");
      await waitFor(() => {
        expect(queryByTestId("amount-error")).toBeNull();
        expect(queryByTestId("recipient-error")).toBeNull();
      });
    });

    it("renders 0.00 XTZ fallback when sender balance is unavailable", async () => {
      const emptyStore = makeStore();
      const { getByText } = await render(
        <MobileProviders store={emptyStore}>
          <SendTezFormPage />
        </MobileProviders>
      );

      expect(getByText("Available Balance")).toBeTruthy();
      expect(getByText("0.00 XTZ")).toBeTruthy();
    });
  });
});

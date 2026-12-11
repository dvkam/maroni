import type * as MaroniTezosModule from "@maroni/tezos";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { mockMnemonicAccount } from "@maroni/core";
import { type IDP } from "@maroni/social-auth";
import {
  type MaroniStore,
  MaroniStoreProvider,
  accountsActions,
  addTestAccount,
  makeQueryClient,
  makeStore,
} from "@maroni/state";
import { getPublicKeyPairFromSk } from "@maroni/tezos";
import { ToastProvider } from "@maroni/utils";
import { useRouter } from "expo-router";
import { Text, TouchableOpacity, View } from "react-native";

import { AppleAuth } from "./AppleAuth";
import { FacebookAuth } from "./FacebookAuth";
import { forIDP } from "./forIDP";
import { GoogleAuth } from "./GoogleAuth";
import { RedditAuth } from "./RedditAuth";
import { TwitterAuth } from "./TwitterAuth";
import { useOnboardingAuth } from "./useOnboardingAuth";
import { useRedirectToAuthorized } from "./useRedirectToAuthorized";

const { mockGetCredentials, mockLogout, mockPurge, mockWeb3Auth } = vi.hoisted(() => ({
  mockGetCredentials: vi.fn(),
  mockLogout: vi.fn(),
  mockPurge: vi.fn().mockResolvedValue(undefined),
  mockWeb3Auth: {
    connected: false,
    init: vi.fn().mockResolvedValue(undefined),
    login: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    userInfo: vi.fn(),
    provider: {
      request: vi.fn(),
    },
    privKey: "",
  },
}));

vi.mock("./AuthClient", () => ({
  web3auth: mockWeb3Auth,
}));

vi.mock("../../store", () => ({
  persistor: {
    purge: mockPurge,
  },
}));

vi.mock("@maroni/tezos", async () => {
  const actual = await vi.importActual<typeof MaroniTezosModule>("@maroni/tezos");
  return {
    ...actual,
    getPublicKeyPairFromSk: vi.fn().mockResolvedValue({
      pk: "edpkvTestPublicKey1234567890",
      pkh: "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb",
    }),
  };
});

describe("mobile auth services", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("forIDP", () => {
    it("returns the matching Auth subclass for each supported mobile IDP", () => {
      expect(forIDP("google")).toBeInstanceOf(GoogleAuth);
      expect(forIDP("facebook")).toBeInstanceOf(FacebookAuth);
      expect(forIDP("twitter")).toBeInstanceOf(TwitterAuth);
      expect(forIDP("reddit")).toBeInstanceOf(RedditAuth);
      expect(forIDP("apple")).toBeInstanceOf(AppleAuth);
    });

    it("throws for email auth and unsupported IDPs", () => {
      expect(() => forIDP("email")).toThrow("Email auth is not supported on mobile");
      expect(() => forIDP("unknown" as IDP)).toThrow("Unsupported IDP: unknown");
    });
  });

  describe("Auth base class & IDP login/logout", () => {
    const validHexPrivKey = "11".repeat(32);

    beforeEach(() => {
      mockWeb3Auth.connected = false;
      mockWeb3Auth.init.mockResolvedValue(undefined);
      mockWeb3Auth.login.mockResolvedValue(undefined);
      mockWeb3Auth.logout.mockResolvedValue(undefined);
      mockWeb3Auth.userInfo.mockReturnValue({
        email: "user@example.com",
        name: "Test User",
        profileImage: "https://example.com/pic.png",
        verifierId: "verifier-1",
      });
      mockWeb3Auth.provider.request.mockResolvedValue(validHexPrivKey);
    });

    it("initializes web3auth, logs in, encodes secp256k1 secretKey, and logs out across IDPs", async () => {
      for (const idp of ["google", "facebook", "twitter", "reddit", "apple"] as const) {
        mockWeb3Auth.connected = false;
        const auth = forIDP(idp);
        const creds = await auth.getCredentials();

        expect(mockWeb3Auth.init).toHaveBeenCalled();
        expect(mockWeb3Auth.login).toHaveBeenCalled();
        expect(creds.secretKey).toMatch(/^spsk/);
        expect(creds.email).toBe("user@example.com");
        expect(creds.id).toBe("verifier-1");
        expect(creds.imageUrl).toBe("https://example.com/pic.png");

        await auth.logout();
        expect(mockWeb3Auth.logout).toHaveBeenCalled();
      }
    });

    it("propagates errors from web3auth login and logout", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      mockWeb3Auth.login.mockRejectedValueOnce(new Error("login cancelled"));
      mockWeb3Auth.logout.mockRejectedValueOnce(new Error("logout failed"));

      const auth = forIDP("google");
      await expect(auth.login()).rejects.toThrow("login cancelled");
      await expect(auth.logout()).rejects.toThrow("logout failed");
      errorSpy.mockRestore();
    });
  });

  describe("useRedirectToAuthorized", () => {
    const RedirectHarness = () => {
      useRedirectToAuthorized();
      return <Text>Redirect Harness</Text>;
    };

    it("pushes /home when a current account is set", async () => {
      const push = vi.fn();
      const dismissAll = vi.fn();
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
      vi.mocked(useRouter).mockReturnValue({
        push,
        replace: vi.fn(),
        back: vi.fn(),
        canGoBack: vi.fn(() => false),
        dismissAll,
      } as unknown as ReturnType<typeof useRouter>);

      const store = makeStore();
      const account = mockMnemonicAccount(0);
      addTestAccount(store, account);
      store.dispatch(accountsActions.setCurrent(account.address.pkh));

      await render(
        <MaroniStoreProvider store={store}>
          <RedirectHarness />
        </MaroniStoreProvider>
      );

      await waitFor(() => {
        expect(push).toHaveBeenCalledWith("/home");
      });
      expect(dismissAll).not.toHaveBeenCalled();
      logSpy.mockRestore();
    });

    it("calls dismissAll when no current account exists and router can go back", async () => {
      const push = vi.fn();
      const dismissAll = vi.fn();
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
      vi.mocked(useRouter).mockReturnValue({
        push,
        replace: vi.fn(),
        back: vi.fn(),
        canGoBack: vi.fn(() => true),
        dismissAll,
      } as unknown as ReturnType<typeof useRouter>);

      const store = makeStore();

      await render(
        <MaroniStoreProvider store={store}>
          <RedirectHarness />
        </MaroniStoreProvider>
      );

      await waitFor(() => {
        expect(dismissAll).toHaveBeenCalledTimes(1);
      });
      expect(push).not.toHaveBeenCalled();
      logSpy.mockRestore();
    });

    it("does not navigate when no account exists and router cannot go back", async () => {
      const push = vi.fn();
      const dismissAll = vi.fn();
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
      vi.mocked(useRouter).mockReturnValue({
        push,
        replace: vi.fn(),
        back: vi.fn(),
        canGoBack: vi.fn(() => false),
        dismissAll,
      } as unknown as ReturnType<typeof useRouter>);

      const store = makeStore();

      await render(
        <MaroniStoreProvider store={store}>
          <RedirectHarness />
        </MaroniStoreProvider>
      );

      expect(push).not.toHaveBeenCalled();
      expect(dismissAll).not.toHaveBeenCalled();
      logSpy.mockRestore();
    });
  });

  describe("useOnboardingAuth", () => {
    const AuthHarness = () => {
      const { onGoogleLogin, onAppleLogin, logout } = useOnboardingAuth();
      return (
        <View>
          <TouchableOpacity onPress={() => void onGoogleLogin()} testID="google-login">
            <Text>Google</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => void onAppleLogin()} testID="apple-login">
            <Text>Apple</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => void logout("google")} testID="logout-google">
            <Text>Logout Google</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => void logout()} testID="logout-plain">
            <Text>Logout Plain</Text>
          </TouchableOpacity>
        </View>
      );
    };

    const renderWithStore = (store: MaroniStore) =>
      render(
        <ToastProvider toast={() => undefined}>
          <QueryClientProvider client={makeQueryClient()}>
            <MaroniStoreProvider store={store}>
              <AuthHarness />
            </MaroniStoreProvider>
          </QueryClientProvider>
        </ToastProvider>
      );

    it("restores a social account on Google login and logs out with IDP", async () => {
      const getCredsSpy = vi
        .spyOn(GoogleAuth.prototype, "getCredentials")
        .mockImplementation(mockGetCredentials);
      const logoutSpy = vi.spyOn(GoogleAuth.prototype, "logout").mockImplementation(mockLogout);

      mockGetCredentials.mockResolvedValueOnce({
        secretKey: "edskFakeSecretKey",
        name: "Alice",
        id: "alice-1",
        email: "alice@example.com",
      });
      mockLogout.mockResolvedValueOnce(undefined);

      const store = makeStore();
      const { getByTestId } = await renderWithStore(store);

      await fireEvent.press(getByTestId("google-login"));

      await waitFor(() => {
        expect(getPublicKeyPairFromSk).toHaveBeenCalledWith("edskFakeSecretKey");
        expect(store.getState().accounts.items).toHaveLength(1);
      });

      const restored = store.getState().accounts.items[0];
      expect(restored?.label).toBe("alice@example.com");
      expect(restored?.type).toBe("social");

      await fireEvent.press(getByTestId("logout-google"));

      await waitFor(() => {
        expect(mockLogout).toHaveBeenCalledTimes(1);
        expect(mockPurge).toHaveBeenCalledTimes(1);
        expect(store.getState().accounts.items).toHaveLength(0);
      });

      getCredsSpy.mockRestore();
      logoutSpy.mockRestore();
    });

    it("falls back to name/id when email is empty and supports logout without IDP", async () => {
      const getCredsSpy = vi.spyOn(AppleAuth.prototype, "getCredentials").mockResolvedValueOnce({
        secretKey: "edskAppleKey",
        name: "Apple User",
        id: "apple-42",
        email: "",
      });

      const store = makeStore();
      const { getByTestId } = await renderWithStore(store);

      await fireEvent.press(getByTestId("apple-login"));

      await waitFor(() => {
        expect(store.getState().accounts.items).toHaveLength(1);
      });
      expect(store.getState().accounts.items[0]?.label).toBe("Apple User");

      await fireEvent.press(getByTestId("logout-plain"));

      await waitFor(() => {
        expect(mockPurge).toHaveBeenCalledTimes(1);
        expect(store.getState().accounts.items).toHaveLength(0);
      });

      getCredsSpy.mockRestore();
    });
  });
});

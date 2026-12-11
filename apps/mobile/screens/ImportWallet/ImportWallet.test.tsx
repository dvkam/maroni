import type * as MaroniStateModule from "@maroni/state";
import type * as MaroniTezosModule from "@maroni/tezos";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  MaroniStoreProvider,
  accountsActions,
  addTestAccount,
  generate24WordMnemonic,
  makeQueryClient,
  makeStore,
  useGetDecryptedMnemonic,
  useRestoreFromMnemonic,
  useRestoreFromSecretKey,
} from "@maroni/state";
import { decryptSecretKey } from "@maroni/tezos";
import { ToastProvider } from "@maroni/utils";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { type ReactNode } from "react";
import { Text, TouchableOpacity } from "react-native";

import { MnemonicPasswordModal } from "./components/MnemonicPasswordModal";
import { ImportWallet } from "./ImportWallet";
import { SeedPhrase } from "./SeedPhrase";
import {
  type Mode,
  type SetupPasswordAllFormValues,
  type SetupPasswordFormValues,
  useGetSetupPasswordSubmitHandler,
} from "./useGetSetupPasswordSubmitHandler";
import { ModalProvider } from "../../providers/ModalProvider";

const { VALID_24_WORD_MNEMONIC } = vi.hoisted(() => ({
  VALID_24_WORD_MNEMONIC:
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art",
}));

vi.mock("@maroni/state", async () => {
  const actual = await vi.importActual<typeof MaroniStateModule>("@maroni/state");
  return {
    ...actual,
    generate24WordMnemonic: vi.fn().mockResolvedValue(VALID_24_WORD_MNEMONIC),
    useRestoreFromMnemonic: vi.fn(),
    useRestoreFromSecretKey: vi.fn(),
    useGetDecryptedMnemonic: vi.fn(),
  };
});

vi.mock("@maroni/tezos", async () => {
  const actual = await vi.importActual<typeof MaroniTezosModule>("@maroni/tezos");
  return {
    ...actual,
    decryptSecretKey: vi.fn().mockResolvedValue("edskDecrypted"),
  };
});

const Wrapper = ({ store, children }: { store: MaroniStore; children: ReactNode }) => (
  <ToastProvider toast={() => undefined}>
    <QueryClientProvider client={makeQueryClient()}>
      <MaroniStoreProvider store={store}>
        <ModalProvider>{children}</ModalProvider>
      </MaroniStoreProvider>
    </QueryClientProvider>
  </ToastProvider>
);

describe("ImportWallet screens and hooks", () => {
  const account0 = mockMnemonicAccount(0);
  const mockRestoreFromMnemonic = vi.fn();
  const mockRestoreFromSecretKey = vi.fn();
  const mockGetDecryptedMnemonic = vi.fn();
  let store: MaroniStore;

  beforeEach(() => {
    vi.clearAllMocks();
    store = makeStore();
    mockRestoreFromMnemonic.mockResolvedValue([account0]);
    mockRestoreFromSecretKey.mockResolvedValue(undefined);
    mockGetDecryptedMnemonic.mockResolvedValue(VALID_24_WORD_MNEMONIC);
    vi.mocked(useRestoreFromMnemonic).mockReturnValue(mockRestoreFromMnemonic);
    vi.mocked(useRestoreFromSecretKey).mockReturnValue(mockRestoreFromSecretKey);
    vi.mocked(useGetDecryptedMnemonic).mockReturnValue(mockGetDecryptedMnemonic);
  });

  describe("ImportWallet screen", () => {
    it("navigates to /seed-phrase and supports back navigation", async () => {
      const push = vi.fn();
      const back = vi.fn();
      vi.mocked(useRouter).mockReturnValue({
        push,
        replace: vi.fn(),
        back,
      } as unknown as ReturnType<typeof useRouter>);

      const { getByText, getAllByRole } = await render(<ImportWallet />);

      expect(getByText("How would you like to import your wallet?")).toBeTruthy();
      expect(getByText("Backup")).toBeTruthy();
      expect(getByText("Secret Key")).toBeTruthy();

      await fireEvent.press(getByText("Seed Phrase"));
      expect(push).toHaveBeenCalledWith("/seed-phrase");

      await fireEvent.press(getAllByRole("button")[0]!);
      expect(back).toHaveBeenCalledTimes(1);
    });
  });

  describe("SeedPhrase screen", () => {
    it("pastes a 24-word mnemonic, clears it, and opens MnemonicPasswordModal on valid import", async () => {
      const back = vi.fn();
      vi.mocked(useRouter).mockReturnValue({
        push: vi.fn(),
        replace: vi.fn(),
        back,
      } as unknown as ReturnType<typeof useRouter>);
      vi.mocked(Clipboard.getStringAsync).mockResolvedValue(VALID_24_WORD_MNEMONIC);

      const { getByText, getByPlaceholderText, getAllByRole } = await render(
        <Wrapper store={store}>
          <SeedPhrase />
        </Wrapper>
      );

      expect(getByText("Seed Phrase")).toBeTruthy();

      await fireEvent.press(getByText("Paste"));
      await waitFor(() => {
        expect(getByPlaceholderText("word #1").props["value"]).toBe("abandon");
        expect(getByPlaceholderText("word #24").props["value"]).toBe("art");
      });

      await fireEvent.press(getByText("Clear"));
      await waitFor(() => {
        expect(getByPlaceholderText("word #1").props["value"]).toBe("");
      });

      // Re-paste and submit valid mnemonic -> opens password modal
      await fireEvent.press(getByText("Paste"));
      await waitFor(() => {
        expect(getByPlaceholderText("word #24").props["value"]).toBe("art");
      });

      await fireEvent.press(getByText("Import"));
      await waitFor(() => {
        expect(getByText("Enter Password")).toBeTruthy();
      });

      await fireEvent.press(getAllByRole("button")[0]!);
      expect(back).toHaveBeenCalledTimes(1);
    });
  });

  describe("MnemonicPasswordModal", () => {
    it("validates required password and submits mnemonic import", async () => {
      const mnemonicWords = VALID_24_WORD_MNEMONIC.split(" ").map(val => ({ val }));
      const { getByText, getByPlaceholderText, getByTestId } = await render(
        <Wrapper store={store}>
          <MnemonicPasswordModal mnemonic={mnemonicWords} />
        </Wrapper>
      );

      // Submit empty -> validation error
      await fireEvent.press(getByText("Import"));
      await waitFor(() => {
        expect(getByTestId("amount-error")).toBeTruthy();
        expect(getByText("Password is required")).toBeTruthy();
      });

      // Enter password and submit
      await fireEvent.changeText(getByPlaceholderText("Your password"), "strong-pass");
      await fireEvent.press(getByText("Import"));

      await waitFor(() => {
        expect(mockRestoreFromMnemonic).toHaveBeenCalledWith(
          expect.objectContaining({
            mnemonic: VALID_24_WORD_MNEMONIC,
            password: "strong-pass",
            curve: "ed25519",
            isVerified: true,
          })
        );
      });
    });
  });

  describe("useGetSetupPasswordSubmitHandler", () => {
    const HandlerHarness = ({
      mode,
      formValues,
      allFormValues,
    }: {
      mode: Mode;
      formValues: SetupPasswordFormValues;
      allFormValues: SetupPasswordAllFormValues;
    }) => {
      const { onSubmit } = useGetSetupPasswordSubmitHandler(mode);
      return (
        <TouchableOpacity
          onPress={() => void onSubmit(formValues, allFormValues)}
          testID="run-submit"
        >
          <Text>Run</Text>
        </TouchableOpacity>
      );
    };

    it("handles new_mnemonic mode by generating mnemonic and setting current account & password", async () => {
      mockRestoreFromMnemonic.mockImplementationOnce(() => {
        addTestAccount(store, account0);
        return Promise.resolve([account0]);
      });

      const { getByTestId } = await render(
        <Wrapper store={store}>
          <HandlerHarness
            allFormValues={{ accountName: "Fresh Wallet" }}
            formValues={{ password: "pw1" }}
            mode="new_mnemonic"
          />
        </Wrapper>
      );

      await fireEvent.press(getByTestId("run-submit"));

      await waitFor(() => {
        expect(generate24WordMnemonic).toHaveBeenCalledTimes(1);
        expect(mockRestoreFromMnemonic).toHaveBeenCalledWith(
          expect.objectContaining({
            mnemonic: VALID_24_WORD_MNEMONIC,
            password: "pw1",
            label: "Fresh Wallet",
            isVerified: false,
          })
        );
        expect(store.getState().accounts.current).toBe(account0.address.pkh);
        expect(store.getState().accounts.password).toBe("pw1");
      });
    });

    it("handles secret_key mode by decrypting and restoring secret key", async () => {
      const { getByTestId } = await render(
        <Wrapper store={store}>
          <HandlerHarness
            allFormValues={{ secretKey: "edeskEncrypted", secretKeyPassword: "skpw" }}
            formValues={{ password: "pw2" }}
            mode="secret_key"
          />
        </Wrapper>
      );

      await fireEvent.press(getByTestId("run-submit"));

      await waitFor(() => {
        expect(decryptSecretKey).toHaveBeenCalledWith("edeskEncrypted", "skpw");
        expect(mockRestoreFromSecretKey).toHaveBeenCalledWith("edskDecrypted", "pw2", "Account");
      });
    });

    it("handles verification mode by decrypting current account mnemonic without logging it", async () => {
      const logSpies = (["log", "info", "warn", "error", "debug"] as const).map(method =>
        vi.spyOn(console, method).mockImplementation(() => undefined)
      );
      addTestAccount(store, account0);
      store.dispatch(accountsActions.setCurrent(account0.address.pkh));

      const { getByTestId } = await render(
        <Wrapper store={store}>
          <HandlerHarness allFormValues={{}} formValues={{ password: "pw3" }} mode="verification" />
        </Wrapper>
      );

      await fireEvent.press(getByTestId("run-submit"));

      await waitFor(() => {
        expect(mockGetDecryptedMnemonic).toHaveBeenCalledWith(account0, "pw3");
      });
      for (const spy of logSpies) {
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
      }
    });
  });
});

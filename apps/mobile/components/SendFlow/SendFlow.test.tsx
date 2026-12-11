import { QueryClientProvider } from "@tanstack/react-query";
import type * as MaroniCoreModule from "@maroni/core";
import type * as MaroniStateModule from "@maroni/state";
import type * as MaroniTezosModule from "@maroni/tezos";
import { type TezosToolkit } from "@taquito/taquito";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import {
  type EstimatedAccountOperations,
  type TezTransfer,
  estimate,
  executeOperations,
  mockImplicitAccount,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";
import {
  type MaroniStore,
  MaroniStoreProvider,
  accountsActions,
  addTestAccount,
  estimateAndUpdateBatch,
  makeQueryClient,
  makeStore,
  networksActions,
  useGetSecretKey,
} from "@maroni/state";
import {
  MAINNET,
  SHADOWNET,
  getPublicKeyPairFromSk,
  makeToolkit,
  parseImplicitPkh,
} from "@maroni/tezos";
import { ToastProvider } from "@maroni/utils";
import * as WebBrowser from "expo-web-browser";
import { type ReactNode } from "react";
import { Alert, Text, TouchableOpacity, View } from "react-native";

import {
  useAddToBatchFormAction,
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
  usePreviewOperations,
} from "./onSubmitFormActionHooks";
import { SignButton } from "./SignButton";
import { SignPage } from "./Tez/SignPage";
import {
  FormSubmitButton,
  type SignPageProps,
  formDefaultValues,
  getSmallestUnit,
  makeValidateDecimals,
  useSignPageHelpers,
} from "./utils";
import { ModalProvider } from "../../providers/ModalProvider";

const { mockForIDPGetCredentials, mockToast } = vi.hoisted(() => {
  const toast = Object.assign(vi.fn(), { close: vi.fn() });
  return {
    mockForIDPGetCredentials: vi.fn().mockResolvedValue({
      secretKey: "edskSocialKey",
      name: "Social User",
      id: "social-1",
      email: "social@example.com",
    }),
    mockToast: toast,
  };
});

vi.mock("../../services/auth", () => ({
  forIDP: vi.fn(() => ({
    getCredentials: mockForIDPGetCredentials,
    logout: vi.fn(),
  })),
}));

vi.mock("@maroni/components/ui", () => ({
  useToast: () => mockToast,
}));

vi.mock("@maroni/core", async () => {
  const actual = await vi.importActual<typeof MaroniCoreModule>("@maroni/core");
  return {
    ...actual,
    estimate: vi.fn(),
    executeOperations: vi.fn(),
  };
});

vi.mock("@maroni/tezos", async () => {
  const actual = await vi.importActual<typeof MaroniTezosModule>("@maroni/tezos");
  return {
    ...actual,
    makeToolkit: vi.fn(),
  };
});

vi.mock("@maroni/state", async () => {
  const actual = await vi.importActual<typeof MaroniStateModule>("@maroni/state");
  return {
    ...actual,
    useGetSecretKey: vi.fn(),
    estimateAndUpdateBatch: vi.fn(() => () => Promise.resolve()),
  };
});

const Wrapper = ({ store, children }: { store: MaroniStore; children: ReactNode }) => (
  <ToastProvider toast={mockToast}>
    <QueryClientProvider client={makeQueryClient()}>
      <MaroniStoreProvider store={store}>
        <ModalProvider>{children}</ModalProvider>
      </MaroniStoreProvider>
    </QueryClientProvider>
  </ToastProvider>
);

const SOCIAL_SECRET_KEY =
  "edskRk1hRPhBCsGRDfqRBKDY5ecPKLfBhQDC4MvmWwa8i8dXUiGEyWJ7vUDjFo1k59PHfRrQKSEM9ieJNH3FbqrrDFg18ZZorh";
const OTHER_SOCIAL_SECRET_KEY =
  "edskRicpWcBughiZrP7jDEXse7gMSwa1HG6CEEHZa9y6eBYfpoAii3BqFdemgfpehhbGjxgkPpECxqcCQReGNLsAsh46TwGDEA";

const mockSocialCredentials = (secretKey: string) =>
  mockForIDPGetCredentials.mockResolvedValueOnce({
    secretKey,
    name: "Social User",
    id: "social-1",
    email: "social@example.com",
  });

const socialSignerFor = async (secretKey: string) => {
  const { pkh } = await getPublicKeyPairFromSk(secretKey);
  return { ...mockSocialAccount(2), address: parseImplicitPkh(pkh) };
};

describe("SendFlow utilities, hooks, and components", () => {
  const mnemonicAccount = mockMnemonicAccount(0);
  const secretKeyAccount = mockSecretKeyAccount(1);
  const socialAccount = mockSocialAccount(2);
  const ledgerAccount = mockLedgerAccount(3);
  const recipientAccount = mockImplicitAccount(5);

  const sampleTransfer: TezTransfer = {
    type: "tez",
    amount: "1500000",
    recipient: recipientAccount.address,
  };

  const makeEstimatedOps = (signer = mnemonicAccount): EstimatedAccountOperations => ({
    type: "implicit",
    sender: signer,
    signer,
    operations: [sampleTransfer],
    network: MAINNET,
    estimates: [
      {
        fee: 400,
        gasLimit: 1500,
        storageLimit: 0,
      },
    ],
  });

  let store: MaroniStore;

  beforeEach(() => {
    vi.clearAllMocks();
    store = makeStore();
    addTestAccount(store, mnemonicAccount);
    addTestAccount(store, secretKeyAccount);
    addTestAccount(store, socialAccount);
    addTestAccount(store, ledgerAccount);
    store.dispatch(accountsActions.setCurrent(mnemonicAccount.address.pkh));
    vi.mocked(useGetSecretKey).mockReturnValue(vi.fn().mockResolvedValue("edskDecryptedKey"));
    vi.mocked(makeToolkit).mockResolvedValue({} as unknown as TezosToolkit);
  });

  describe("pure helpers", () => {
    it("computes formDefaultValues from form, sender, or empty fallback", () => {
      expect(formDefaultValues({ form: { sender: "tz1custom", amount: "5" } })).toEqual({
        sender: "tz1custom",
        amount: "5",
      });
      expect(formDefaultValues({ sender: mnemonicAccount })).toEqual({
        sender: mnemonicAccount.address.pkh,
      });
      expect(formDefaultValues({})).toEqual({});
    });

    it("computes getSmallestUnit for positive, zero, and negative decimals", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      expect(getSmallestUnit(0)).toBe("1");
      expect(getSmallestUnit(6)).toBe("0.000001");
      expect(getSmallestUnit(-2)).toBe("1");
      expect(warnSpy).toHaveBeenCalledWith("Decimals cannot be negative");
      warnSpy.mockRestore();
    });

    it("validates decimal precision with makeValidateDecimals", () => {
      const validate = makeValidateDecimals(6);
      expect(validate("10")).toBe(true);
      expect(validate("10.123456")).toBe(true);
      expect(validate("10.1234567")).toBe("Please enter a value with up to 6 decimal places");
    });

    it("renders FormSubmitButton with default title, custom title, and disabled/loading state", async () => {
      const onPress = vi.fn();
      const { getByText, rerender } = await render(<FormSubmitButton onPress={onPress} />);
      expect(getByText("Preview")).toBeTruthy();

      await rerender(<FormSubmitButton isLoading title="Submitting" />);
      expect(getByText("Submitting")).toBeTruthy();
    });
  });

  describe("SignButton", () => {
    it("disables submit until password is valid, shows error on blur, and respects isOuterFormValid", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const { getByRole, getByTestId, queryByText, rerender } = await render(
        <Wrapper store={store}>
          <SignButton
            isOuterFormValid={false}
            network={MAINNET}
            onSubmit={onSubmit}
            signer={mnemonicAccount}
          />
        </Wrapper>
      );

      expect(queryByText("Password is required")).toBeNull();
      expect(getByRole("button").props["disabled"]).toBe(true);

      await fireEvent(getByTestId("password"), "blur");
      await waitFor(() => {
        expect(queryByText("Password is required")).toBeTruthy();
      });

      await fireEvent.changeText(getByTestId("password"), "my-secret-password");
      await waitFor(() => {
        expect(queryByText("Password is required")).toBeNull();
      });
      // Outer form is still invalid so submit remains disabled
      expect(getByRole("button").props["disabled"]).toBe(true);

      await rerender(
        <Wrapper store={store}>
          <SignButton
            isOuterFormValid
            network={MAINNET}
            onSubmit={onSubmit}
            signer={mnemonicAccount}
          />
        </Wrapper>
      );
      await waitFor(() => {
        expect(getByRole("button").props["disabled"]).toBe(false);
      });
    });

    it("signs with mnemonic account using password", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const { getByTestId, getByText } = await render(
        <Wrapper store={store}>
          <SignButton network={MAINNET} onSubmit={onSubmit} signer={mnemonicAccount} />
        </Wrapper>
      );

      await fireEvent.changeText(getByTestId("password"), "my-secret-password");
      await fireEvent(getByTestId("password"), "blur");
      await fireEvent.press(getByText("Confirm Transaction"));

      await waitFor(() => {
        expect(makeToolkit).toHaveBeenCalledWith({
          type: "mnemonic",
          secretKey: "edskDecryptedKey",
          network: MAINNET,
          account: mnemonicAccount,
        });
        expect(onSubmit).toHaveBeenCalledTimes(1);
      });
    });

    it("signs with secret_key account using password", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const { getByTestId, getByText } = await render(
        <Wrapper store={store}>
          <SignButton
            network={MAINNET}
            onSubmit={onSubmit}
            signer={secretKeyAccount}
            text="Sign Now"
          />
        </Wrapper>
      );

      await fireEvent.changeText(getByTestId("password"), "sk-pass");
      await fireEvent(getByTestId("password"), "blur");
      await fireEvent.press(getByText("Sign Now"));

      await waitFor(() => {
        expect(makeToolkit).toHaveBeenCalledWith({
          type: "secret_key",
          secretKey: "edskDecryptedKey",
          network: MAINNET,
          account: secretKeyAccount,
        });
        expect(onSubmit).toHaveBeenCalledTimes(1);
      });
    });

    it("signs with social account via IDP credentials", async () => {
      const signer = await socialSignerFor(SOCIAL_SECRET_KEY);
      mockSocialCredentials(SOCIAL_SECRET_KEY);
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const { getByText } = await render(
        <Wrapper store={store}>
          <SignButton network={MAINNET} onSubmit={onSubmit} signer={signer} />
        </Wrapper>
      );

      await fireEvent.press(getByText("Confirm Transaction"));

      await waitFor(() => {
        expect(mockForIDPGetCredentials).toHaveBeenCalledTimes(1);
        expect(makeToolkit).toHaveBeenCalledWith({
          type: "social",
          secretKey: SOCIAL_SECRET_KEY,
          network: MAINNET,
          account: signer,
        });
        expect(onSubmit).toHaveBeenCalledTimes(1);
      });
    });

    it("does not sign when the user signs in with a different social account", async () => {
      const signer = await socialSignerFor(SOCIAL_SECRET_KEY);
      mockSocialCredentials(OTHER_SOCIAL_SECRET_KEY);
      // The real makeToolkit: it is what refuses the wrong sign-in.
      const actual = await vi.importActual<typeof MaroniTezosModule>("@maroni/tezos");
      vi.mocked(makeToolkit).mockImplementationOnce(actual.makeToolkit);
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const { getByText } = await render(
        <Wrapper store={store}>
          <SignButton network={MAINNET} onSubmit={onSubmit} signer={signer} />
        </Wrapper>
      );

      await fireEvent.press(getByText("Confirm Transaction"));

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({
            status: "error",
            description:
              "You're signed in with an account that doesn't own this wallet account. Nothing was signed. Sign in with the account you used when you added it.",
          })
        )
      );
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("signs with ledger account and closes the ledger info toast", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const { getByText } = await render(
        <Wrapper store={store}>
          <SignButton network={MAINNET} onSubmit={onSubmit} signer={ledgerAccount} />
        </Wrapper>
      );

      await fireEvent.press(getByText("Confirm Transaction"));

      await waitFor(() => {
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({ id: "ledger-sign-toast", status: "info" })
        );
        expect(makeToolkit).toHaveBeenCalledWith({
          type: "ledger",
          account: ledgerAccount,
          network: MAINNET,
        });
        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(mockToast.close).toHaveBeenCalledWith("ledger-sign-toast");
      });
    });
  });

  describe("SignPage & useSignPageHelpers", () => {
    it("renders SignPage with formatted amount, fee, sender, and recipient", async () => {
      const ops = makeEstimatedOps();
      const { getByText } = await render(
        <Wrapper store={store}>
          <SignPage mode="single" operations={ops} />
        </Wrapper>
      );

      expect(getByText("Sign Transaction")).toBeTruthy();
      expect(getByText("1.500000 XTZ")).toBeTruthy();
      expect(getByText("Fee: 0.000400 XTZ")).toBeTruthy();
      expect(getByText(mnemonicAccount.address.pkh)).toBeTruthy();
      expect(getByText(recipientAccount.address.pkh)).toBeTruthy();
    });

    it("signs on the network the operation was prepared on, not the one selected since", async () => {
      const toolkit = {} as unknown as TezosToolkit;
      vi.mocked(makeToolkit).mockResolvedValueOnce(toolkit);
      vi.mocked(executeOperations).mockResolvedValueOnce({
        opHash: "ooSignedOpHash",
      } as unknown as Awaited<ReturnType<typeof executeOperations>>);
      const alertSpy = vi.spyOn(Alert, "alert").mockImplementation(() => undefined);
      const { getByTestId, getByText } = await render(
        <Wrapper store={store}>
          <SignPage mode="single" operations={makeEstimatedOps()} />
        </Wrapper>
      );
      // Prepared on Mainnet; another network is selected while the page is open.
      await act(() => store.dispatch(networksActions.setCurrent(SHADOWNET)));

      await fireEvent.changeText(getByTestId("password"), "my-secret-password");
      await fireEvent(getByTestId("password"), "blur");
      await fireEvent.press(getByText("Confirm Transaction"));

      await waitFor(() => expect(executeOperations).toHaveBeenCalledTimes(1));
      expect(makeToolkit).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ network: MAINNET })
      );
      expect(executeOperations).toHaveBeenCalledWith(
        expect.objectContaining({ network: MAINNET }),
        toolkit
      );
      alertSpy.mockRestore();
    });

    it("re-estimates operations, marks estimationFailed on error, and alerts on sign", async () => {
      const ops = makeEstimatedOps();
      const updatedOps: EstimatedAccountOperations = {
        ...ops,
        estimates: [{ fee: 900, gasLimit: 1800, storageLimit: 0 }],
      };
      vi.mocked(estimate)
        .mockResolvedValueOnce(updatedOps)
        .mockRejectedValueOnce(new Error("RPC failed"));
      vi.mocked(executeOperations).mockResolvedValueOnce({
        opHash: "ooSignedOpHash",
      } as unknown as Awaited<ReturnType<typeof executeOperations>>);

      const alertSpy = vi.spyOn(Alert, "alert").mockImplementation(() => undefined);

      const HelpersHarness = () => {
        const { fee, estimationFailed, reEstimate, onSign } = useSignPageHelpers(ops);
        return (
          <View>
            <Text testID="fee">{String(fee)}</Text>
            <Text testID="failed">{String(estimationFailed)}</Text>
            <TouchableOpacity
              onPress={() => void reEstimate(secretKeyAccount.address.pkh)}
              testID="re-estimate"
            >
              <Text>Re-estimate</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void onSign({} as unknown as TezosToolkit)}
              testID="sign"
            >
              <Text>Sign</Text>
            </TouchableOpacity>
          </View>
        );
      };

      const { getByTestId } = await render(
        <Wrapper store={store}>
          <HelpersHarness />
        </Wrapper>
      );

      expect(getByTestId("fee").props["children"]).toBe("400");
      expect(getByTestId("failed").props["children"]).toBe("false");

      // Successful re-estimation
      await fireEvent.press(getByTestId("re-estimate"));
      await waitFor(() => {
        expect(getByTestId("fee").props["children"]).toBe("900");
        expect(getByTestId("failed").props["children"]).toBe("false");
      });

      // Failed re-estimation sets estimationFailed=true
      await fireEvent.press(getByTestId("re-estimate"));
      await waitFor(() => {
        expect(getByTestId("failed").props["children"]).toBe("true");
      });

      // Sign triggers executeOperations and Alert with explorer action
      await fireEvent.press(getByTestId("sign"));
      await waitFor(() => {
        expect(executeOperations).toHaveBeenCalledTimes(1);
        expect(alertSpy).toHaveBeenCalledWith(
          "Operation Submitted",
          expect.any(String),
          expect.any(Array)
        );
      });

      const buttons = alertSpy.mock.calls[0]?.[2];
      const explorerBtn = buttons?.find(b => b.text === "Open in Explorer");
      explorerBtn?.onPress?.();
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
        `${MAINNET.tzktExplorerUrl}/ooSignedOpHash`
      );
      alertSpy.mockRestore();
    });
  });

  describe("onSubmitFormActionHooks", () => {
    type SimpleFormValues = { sender: string };

    const DummySignPage = ({ operations, goBack }: SignPageProps) => (
      <View>
        <Text testID="dummy-sign">Sign {operations.sender.address.pkh}</Text>
        {goBack && (
          <TouchableOpacity onPress={goBack} testID="dummy-back">
            <Text>Back</Text>
          </TouchableOpacity>
        )}
      </View>
    );

    const DummyFormPage = ({ form }: { sender?: unknown; form?: SimpleFormValues }) => (
      <Text testID="dummy-form">Form {form?.sender ?? "empty"}</Text>
    );

    it("opens SignPage via useOpenSignPageFormAction, adds to batch, and previews operations", async () => {
      const estimated = makeEstimatedOps();
      vi.mocked(estimate).mockResolvedValue(estimated);

      const HooksHarness = () => {
        const toOp = () => sampleTransfer;
        const openSign = useOpenSignPageFormAction({
          SignPage: DummySignPage,
          FormPage: DummyFormPage,
          defaultFormPageProps: {},
          toOperation: toOp,
        });
        const addToBatch = useAddToBatchFormAction<SimpleFormValues>(toOp);
        const { onFormSubmitActionHandlers } = useHandleOnSubmitFormActions([openSign, addToBatch]);
        const { previewOperation } = usePreviewOperations<SimpleFormValues, SignPageProps>(
          toOp,
          DummySignPage,
          { mode: "single" }
        );

        const values: SimpleFormValues = { sender: mnemonicAccount.address.pkh };

        return (
          <View>
            <TouchableOpacity
              onPress={() => void onFormSubmitActionHandlers[0](values)}
              testID="open-sign"
            >
              <Text>Open Sign</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void onFormSubmitActionHandlers[1](values)}
              testID="add-batch"
            >
              <Text>Add Batch</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => void previewOperation(values)} testID="preview-op">
              <Text>Preview Op</Text>
            </TouchableOpacity>
          </View>
        );
      };

      const { getByTestId } = await render(
        <Wrapper store={store}>
          <HooksHarness />
        </Wrapper>
      );

      await fireEvent.press(getByTestId("open-sign"));
      await waitFor(() => {
        expect(getByTestId("dummy-sign")).toBeTruthy();
      });

      await fireEvent.press(getByTestId("dummy-back"));
      await waitFor(() => {
        expect(getByTestId("dummy-form")).toBeTruthy();
      });

      await fireEvent.press(getByTestId("add-batch"));
      await waitFor(() => {
        expect(estimateAndUpdateBatch).toHaveBeenCalledTimes(1);
        expect(mockToast).toHaveBeenCalledWith({
          description: "Transaction added to batch!",
          status: "success",
        });
      });

      await fireEvent.press(getByTestId("preview-op"));
      await waitFor(() => {
        expect(getByTestId("dummy-sign")).toBeTruthy();
      });
    });
  });
});

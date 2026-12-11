import {
  BeaconMessageType,
  NetworkType,
  type OperationRequestOutput,
} from "@ecadlabs/beacon-wallet";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";
import {
  type EstimatedAccountOperations,
  Hints,
  NetworkMismatchError,
  type Operation,
  type SignPage,
  Titles,
  executeOperations,
  mockContractCall,
  mockContractOrigination,
  mockDelegationOperation,
  mockFinalizeUnstakeOperation,
  mockImplicitAccount,
  mockLedgerAccount,
  mockStakeOperation,
  mockTezOperation,
  mockUndelegationOperation,
  mockUnstakeOperation,
} from "@maroni/core";
import {
  WalletClient,
  makeStore,
  mockToast,
  networksActions,
  useGetSecretKey,
  useValidateWcRequest,
  walletKit,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { ChainMismatchError, GHOSTNET, makeToolkit } from "@maroni/tezos";
import { type JsonRpcResult } from "@walletconnect/jsonrpc-utils";

import {
  act,
  dynamicModalContextMock,
  renderInModal,
  screen,
  userEvent,
  waitFor,
} from "../../../testUtils";
import { SuccessStep } from "../SuccessStep";
import { type SdkSignPageProps, type SignHeaderProps } from "../utils";
import { SingleSignPage } from "./RequestSignPage";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  executeOperations: vi.fn(),
  makeToolkit: vi.fn(),
}));

vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  makeToolkit: vi.fn(),
}));

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useGetSecretKey: vi.fn(),
  useValidateWcRequest: vi.fn(),
  walletKit: {
    core: {},
    metadata: {
      name: "AppMenu test",
      description: "Umami Wallet with WalletConnect",
      url: "https://umamiwallet.com",
      icons: ["https://umamiwallet.com/assets/favicon-32-45gq0g6M.png"],
    },
    respondSessionRequest: vi.fn(),
  },
  createWalletKit: vi.fn(),
}));

// check all types of Modals called by SingleSignOperation
// oxlint-disable-next-line typescript/no-deprecated -- Keep coverage for legacy Ghostnet requests.
const legacyGhostnet = NetworkType.GHOSTNET;

const mockedOperations: Record<SignPage, Operation> = {
  tez: mockTezOperation(0),
  contract_call: mockContractCall(0),
  delegation: mockDelegationOperation(0),
  undelegation: mockUndelegationOperation(0),
  contract_origination: mockContractOrigination(0),
  stake: mockStakeOperation(0),
  unstake: mockUnstakeOperation(0),
  finalize_unstake: mockFinalizeUnstakeOperation(0),
};

const operation: EstimatedAccountOperations = {
  type: "implicit" as const,
  sender: mockImplicitAccount(0),
  signer: mockImplicitAccount(0),
  operations: [],
  network: GHOSTNET,
  estimates: [executeParams({ fee: 123 })],
};

describe("<SingleSignPage />", () => {
  const store = makeStore();
  const user = userEvent.setup();

  const message = {
    id: "messageid",
    type: BeaconMessageType.OperationRequest,
    network: { type: legacyGhostnet },
    appMetadata: { name: "mockDappName", icon: "mockIcon" },
  } as OperationRequestOutput;

  beforeEach(() => {
    store.dispatch(networksActions.setCurrent(GHOSTNET));
    vi.spyOn(walletKit, "respondSessionRequest");
  });

  const testOperation = async (key: string, sdkType: "beacon" | "walletconnect") => {
    operation.operations = [mockedOperations[key]!];
    const headerProps: SignHeaderProps = {
      network: GHOSTNET,
      appName: message.appMetadata.name,
      appIcon: message.appMetadata.icon,
      requestId:
        sdkType === "beacon"
          ? { sdkType, id: message.id }
          : { sdkType, id: 123, topic: "mockTopic" },
    };
    const signProps: SdkSignPageProps = {
      headerProps,
      operation,
    };

    vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));

    vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);

    await renderInModal(<SingleSignPage {...signProps} />, store);

    // Ghostnet is not one of the app's networks any more: it is named as it was added.
    expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*ghostnet$/);
    expect(screen.getByTestId(key)).toBeInTheDocument(); // e.g. tez

    expect(screen.getByTestId("sign-page-header")).toHaveTextContent(Titles[key]!);
    expect(screen.getByTestId("app-name")).toHaveTextContent("mockDappName");
    const hint = Hints[key];
    if (hint && hint.header && hint.description) {
      expect(screen.getByTestId("hints-accordion")).toHaveTextContent(hint.header);
      expect(screen.getByTestId("hints-accordion")).toHaveTextContent(hint.description);
    } else {
      expect(screen.queryByTestId("hints-accordion")).not.toBeInTheDocument();
    }

    expect(screen.getByTestId("sign-page-header")).toHaveTextContent(Titles[key]!);
    expect(screen.getByTestId("app-name")).toHaveTextContent("mockDappName");
    if (hint && hint.header && hint.description) {
      expect(screen.getByTestId("hints-accordion")).toHaveTextContent(hint.header);
      expect(screen.getByTestId("hints-accordion")).toHaveTextContent(hint.description);
    } else {
      expect(screen.queryByTestId("hints-accordion")).not.toBeInTheDocument();
    }
    const signButton = screen.getByRole("button", { name: "Confirm transaction" });
    await waitFor(() => expect(signButton).toBeDisabled());

    await act(() => user.type(screen.getByLabelText("Password"), "ThisIsAPassword"));

    await waitFor(() => expect(signButton).toBeEnabled());

    await act(() => user.click(signButton));

    expect(makeToolkit).toHaveBeenCalledWith({
      type: "mnemonic",
      secretKey: "secretKey",
      network: GHOSTNET,
      account: mockImplicitAccount(0),
    });

    if (sdkType === "beacon") {
      await waitFor(() =>
        expect(WalletClient.respond).toHaveBeenCalledWith({
          type: BeaconMessageType.OperationResponse,
          id: message.id,
          transactionHash: "ophash",
        })
      );
    } else {
      const response: JsonRpcResult = {
        id: 123,
        jsonrpc: "2.0",
        result: {
          hash: "ophash",
          operationHash: "ophash",
        },
      } as unknown as JsonRpcResult;

      await waitFor(() =>
        expect(walletKit.respondSessionRequest).toHaveBeenCalledWith({
          topic: "mockTopic",
          response,
        })
      );
    }

    expect(dynamicModalContextMock.openWith).toHaveBeenCalledWith(<SuccessStep hash="ophash" />, {
      canBeOverridden: true,
    });
    dynamicModalContextMock.openWith.mockClear();
  };

  // One test per operation type: rendering and signing all eight in a single test
  // ran into the time limit on slow CI runners.
  it.each(Object.keys(mockedOperations))(
    "Beacon: handles %s operation and responds",
    async key => {
      vi.spyOn(WalletClient, "respond").mockResolvedValue();

      await testOperation(key, "beacon");
    },
    10000
  );

  it.each(Object.keys(mockedOperations))(
    "WalletConnect: handles valid %s operation and responds",
    async key => {
      vi.mocked(useValidateWcRequest).mockImplementation(() => () => true);

      await testOperation(key, "walletconnect");
    },
    10000
  );

  it("disables confirmation for Ledger signer when gas limit is cleared and re-enables when restored", async () => {
    const ledgerAccount = mockLedgerAccount(0);
    const ledgerOperation: EstimatedAccountOperations = {
      type: "implicit",
      sender: ledgerAccount,
      signer: ledgerAccount,
      operations: [mockTezOperation(0)],
      network: GHOSTNET,
      estimates: [executeParams({ fee: 123 })],
    };

    await renderInModal(
      <SingleSignPage
        headerProps={{
          network: GHOSTNET,
          appName: message.appMetadata.name,
          appIcon: message.appMetadata.icon,
          requestId: { sdkType: "beacon", id: message.id },
        }}
        operation={ledgerOperation}
      />,
      store
    );

    const signButton = screen.getByRole("button", { name: "Confirm transaction" });
    await waitFor(() => expect(signButton).toBeEnabled());

    await act(() => user.click(screen.getByRole("button", { name: "Advanced" })));
    const gasLimitInput = screen.getByLabelText("Gas limit");

    await act(() => user.clear(gasLimitInput));
    await waitFor(() => expect(signButton).toBeDisabled());

    await act(() => user.type(gasLimitInput, "1500"));
    await waitFor(() => expect(signButton).toBeEnabled());
  });

  it.each(["beacon", "walletconnect"] as const)(
    "%s: asks the dApp to send its request again when it would be sent on another network",
    async sdkType => {
      operation.operations = [mockTezOperation(0)];
      vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));
      vi.mocked(useValidateWcRequest).mockImplementation(() => () => true);
      vi.spyOn(WalletClient, "respond").mockResolvedValue();
      vi.mocked(executeOperations).mockRejectedValue(
        new NetworkMismatchError("ghostnet", "mainnet")
      );

      await renderInModal(
        <SingleSignPage
          headerProps={{
            network: GHOSTNET,
            appName: message.appMetadata.name,
            requestId:
              sdkType === "beacon"
                ? { sdkType, id: message.id }
                : { sdkType, id: 123, topic: "mockTopic" },
          }}
          operation={operation}
        />,
        store
      );
      await act(() => user.type(screen.getByLabelText("Password"), "ThisIsAPassword"));
      const signButton = screen.getByRole("button", { name: "Confirm transaction" });
      await waitFor(() => expect(signButton).toBeEnabled());
      await act(() => user.click(signButton));

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({
            status: "error",
            description:
              "This was prepared on ghostnet, but it is being sent on mainnet. Nothing was sent. Ask mockDappName to send it again.",
          })
        )
      );
    }
  );

  it.each(["beacon", "walletconnect"] as const)(
    "%s: says that nothing was sent when the network's RPC now points to another chain",
    async sdkType => {
      operation.operations = [mockTezOperation(0)];
      vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));
      vi.mocked(useValidateWcRequest).mockImplementation(() => () => true);
      vi.spyOn(WalletClient, "respond").mockResolvedValue();
      // As on a built-in network, where the chain is checked when Taquito asks for it to send.
      vi.mocked(executeOperations).mockRejectedValue(new ChainMismatchError("ghostnet"));

      await renderInModal(
        <SingleSignPage
          headerProps={{
            network: GHOSTNET,
            appName: message.appMetadata.name,
            requestId:
              sdkType === "beacon"
                ? { sdkType, id: message.id }
                : { sdkType, id: 123, topic: "mockTopic" },
          }}
          operation={operation}
        />,
        store
      );
      await act(() => user.type(screen.getByLabelText("Password"), "ThisIsAPassword"));
      const signButton = screen.getByRole("button", { name: "Confirm transaction" });
      await waitFor(() => expect(signButton).toBeEnabled());
      await act(() => user.click(signButton));

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({
            status: "error",
            description:
              "ghostnet's RPC now points to a different chain. Nothing was sent. Check the RPC in Network settings.",
          })
        )
      );
    }
  );
});

describe("batch handling", () => {
  it("calls the correct modal", async () => {
    const store = makeStore();
    const user = userEvent.setup();

    const message = {
      id: "messageid",
      type: BeaconMessageType.OperationRequest,
      network: { type: legacyGhostnet },
      appMetadata: { name: "mockDappName", icon: "mockIcon" },
    } as OperationRequestOutput;

    operation.operations = [mockedOperations["tez"]!, mockedOperations["contract_call"]!];

    const headerProps: SignHeaderProps = {
      network: GHOSTNET,
      appName: message.appMetadata.name,
      appIcon: message.appMetadata.icon,
      requestId: { sdkType: "beacon", id: message.id },
    };
    store.dispatch(networksActions.setCurrent(GHOSTNET));

    const signProps: SdkSignPageProps = {
      headerProps: headerProps,
      operation: operation,
    };

    vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));

    vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);
    vi.spyOn(WalletClient, "respond").mockResolvedValue();

    await renderInModal(<SingleSignPage {...signProps} />, store);

    // Ghostnet is not one of the app's networks any more: it is named as it was added.
    expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*ghostnet$/);
    expect(screen.getByTestId("batch")).toBeInTheDocument();

    expect(screen.getByTestId("sign-page-header")).toHaveTextContent(Titles["batch"]!);
    expect(screen.getByTestId("app-name")).toHaveTextContent("mockDappName");

    const signButton = screen.getByRole("button", {
      name: "Confirm transaction",
    });
    await waitFor(() => expect(signButton).toBeDisabled());

    await act(() => user.type(screen.getByLabelText("Password"), "ThisIsAPassword"));

    await waitFor(() => expect(signButton).toBeEnabled());
    await act(() => user.click(signButton));

    expect(makeToolkit).toHaveBeenCalledWith({
      type: "mnemonic",
      secretKey: "secretKey",
      network: GHOSTNET,
      account: mockImplicitAccount(0),
    });

    await waitFor(() =>
      expect(WalletClient.respond).toHaveBeenCalledWith({
        type: BeaconMessageType.OperationResponse,
        id: message.id,
        transactionHash: "ophash",
      })
    );
    expect(dynamicModalContextMock.openWith).toHaveBeenCalledWith(<SuccessStep hash="ophash" />, {
      canBeOverridden: true,
    });
    dynamicModalContextMock.openWith.mockClear();
  });
});

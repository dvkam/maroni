import {
  BeaconMessageType,
  NetworkType,
  type OperationRequestOutput,
} from "@ecadlabs/beacon-wallet";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";
import {
  NetworkMismatchError,
  executeOperations,
  mockImplicitAccount,
  mockTezOperation,
} from "@maroni/core";
import {
  WalletClient,
  makeStore,
  mockToast,
  networksActions,
  useGetSecretKey,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { ChainMismatchError, GHOSTNET, MAINNET, SHADOWNET, makeToolkit } from "@maroni/tezos";

import { TezSignPage } from "./TezSignPage";
import {
  act,
  dynamicModalContextMock,
  render,
  screen,
  userEvent,
  waitFor,
} from "../../../mocks/testUtils";
import { SuccessStep } from "../SuccessStep";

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
}));

// oxlint-disable-next-line typescript/no-deprecated -- Keep coverage for legacy Ghostnet requests.
const legacyGhostnet = NetworkType.GHOSTNET;

describe("<TezSignPage />", () => {
  it("uses correct network", async () => {
    const store = makeStore();

    const user = userEvent.setup();
    const message = {
      id: "messageid",
      type: BeaconMessageType.OperationRequest,
      network: { type: legacyGhostnet },
      appMetadata: {},
    } as OperationRequestOutput;
    const operation = {
      type: "implicit" as const,
      sender: mockImplicitAccount(0),
      signer: mockImplicitAccount(0),
      operations: [mockTezOperation(0)],
      network: GHOSTNET,
      estimates: [executeParams({ fee: 123 })],
    };
    // ghostnet is no longer a default network — simulate a user-added network
    // matching the dApp's requested network type
    store.dispatch(networksActions.upsertNetwork(GHOSTNET));
    store.dispatch(networksActions.setCurrent(MAINNET));
    vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));

    vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);
    vi.spyOn(WalletClient, "respond").mockResolvedValue();

    render(<TezSignPage message={message} operation={operation} />, { store });

    // Ghostnet is not one of the app's networks any more: it is named as it was added.
    expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*ghostnet$/);
    expect(screen.queryByText("Mainnet")).not.toBeInTheDocument();

    await act(() => user.type(screen.getByLabelText("Password"), "Password"));

    const signButton = screen.getByRole("button", {
      name: "Confirm Transaction",
    });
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
    expect(dynamicModalContextMock.openWith).toHaveBeenCalledWith(<SuccessStep hash="ophash" />);
  });

  it("names the network of the estimate, not the one in the request or the selected one", () => {
    const store = makeStore();
    const localNode = { ...SHADOWNET, name: "Local node" };
    store.dispatch(networksActions.upsertNetwork(localNode));
    store.dispatch(networksActions.setCurrent(MAINNET));
    const message = {
      id: "messageid",
      type: BeaconMessageType.OperationRequest,
      network: { type: NetworkType.MAINNET },
      appMetadata: { name: "mockDappName" },
    } as OperationRequestOutput;
    const operation = {
      type: "implicit" as const,
      sender: mockImplicitAccount(0),
      signer: mockImplicitAccount(0),
      operations: [mockTezOperation(0)],
      network: localNode,
      estimates: [executeParams({ fee: 123 })],
    };

    render(<TezSignPage message={message} operation={operation} />, { store });

    expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*Local node$/);
    expect(screen.queryByText("Mainnet")).not.toBeInTheDocument();
  });

  it("asks the dApp to send its request again when it would be sent on another network", async () => {
    const store = makeStore();
    const user = userEvent.setup();
    const message = {
      id: "messageid",
      type: BeaconMessageType.OperationRequest,
      network: { type: NetworkType.MAINNET },
      appMetadata: { name: "mockDappName" },
    } as OperationRequestOutput;
    const operation = {
      type: "implicit" as const,
      sender: mockImplicitAccount(0),
      signer: mockImplicitAccount(0),
      operations: [mockTezOperation(0)],
      network: MAINNET,
      estimates: [executeParams({ fee: 123 })],
    };
    vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));
    vi.mocked(executeOperations).mockRejectedValue(
      new NetworkMismatchError("mainnet", "shadownet")
    );

    render(<TezSignPage message={message} operation={operation} />, { store });

    await act(() => user.type(screen.getByLabelText("Password"), "Password"));
    const signButton = screen.getByRole("button", { name: "Confirm Transaction" });
    await waitFor(() => expect(signButton).toBeEnabled());
    await act(() => user.click(signButton));

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "error",
          description:
            "This was prepared on mainnet, but it is being sent on shadownet. Nothing was sent. Ask mockDappName to send it again.",
        })
      )
    );
  });

  it("says that nothing was sent when the network's RPC now points to another chain", async () => {
    const store = makeStore();
    const user = userEvent.setup();
    const message = {
      id: "messageid",
      type: BeaconMessageType.OperationRequest,
      network: { type: NetworkType.MAINNET },
      appMetadata: { name: "mockDappName" },
    } as OperationRequestOutput;
    const operation = {
      type: "implicit" as const,
      sender: mockImplicitAccount(0),
      signer: mockImplicitAccount(0),
      operations: [mockTezOperation(0)],
      network: MAINNET,
      estimates: [executeParams({ fee: 123 })],
    };
    vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));
    // On a built-in network the chain is checked when Taquito asks for it to send.
    vi.mocked(executeOperations).mockRejectedValue(new ChainMismatchError("mainnet"));

    render(<TezSignPage message={message} operation={operation} />, { store });

    await act(() => user.type(screen.getByLabelText("Password"), "Password"));
    const signButton = screen.getByRole("button", { name: "Confirm Transaction" });
    await waitFor(() => expect(signButton).toBeEnabled());
    await act(() => user.click(signButton));

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "error",
          description:
            "mainnet's RPC now points to a different chain. Nothing was sent. Check the RPC in Network settings.",
        })
      )
    );
  });
});

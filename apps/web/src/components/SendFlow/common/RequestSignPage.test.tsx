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
import { SIGNING_HELD_BY_CHECK } from "@maroni/components";
import { executeParams } from "@maroni/test-utils";
import { ChainMismatchError, GHOSTNET, TEZ, makeToolkit } from "@maroni/tezos";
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
    // Only a contract call has an entrypoint and parameters to show.
    if (key === "contract_call") {
      expect(screen.getByRole("button", { name: "Entrypoint" })).toBeVisible();
    } else {
      expect(screen.queryByRole("button", { name: "Entrypoint" })).not.toBeInTheDocument();
    }
    // Every dApp operation is checked before it is signed.
    expect(screen.getByTestId("what-changes")).toBeInTheDocument();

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
    expect(screen.getByTestId("what-changes")).toBeInTheDocument();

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

// What the node answers to a simulation that applies, with the change to the sender's tez.
const applied = (mutez?: string) => ({
  contents: [
    {
      kind: "transaction",
      metadata: {
        operation_result: {
          status: "applied",
          balance_updates:
            mutez === undefined
              ? []
              : [{ kind: "contract", contract: mockImplicitAccount(0).address.pkh, change: mutez }],
        },
      },
    },
  ],
});

// What the node answers to the reads before a simulation: the sender is revealed, on Ghostnet.
const NODE_STATE: [string, unknown][] = [
  [
    "/context/constants",
    {
      hard_gas_limit_per_operation: "1040000",
      hard_gas_limit_per_block: "1386666",
      hard_storage_limit_per_operation: "60000",
      cost_per_byte: "250",
    },
  ],
  ["/manager_key", mockImplicitAccount(0).pk],
  [`/contracts/${mockImplicitAccount(0).address.pkh}`, { balance: "1000000000", counter: "1" }],
  ["/hash", "BLockGenesisGenesisGenesisGenesisGenesisf79b5d1CoW2"],
  ["/protocols", { protocol: "PsQuebecnLByd3JwTiGadoG4nGWi3HYiLXUjkibeFV8dCFeVMUg" }],
  ["/chain_id", "NetXnHfVqm9iesp"],
];

const reply = (status: number, body: unknown) =>
  ({
    status,
    statusText: status === 200 ? "OK" : "Not Found",
    ok: status === 200,
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => Promise.resolve(body),
    text: async () => Promise.resolve(JSON.stringify(body)),
  }) as unknown as Response;

/**
 * Stands in for the node the check's simulation talks to, over the app's fetch: fixed answers to
 * what it reads first, and the given answer to the simulation. Returns the simulation, to count
 * the requests. The toolkit that signs is not used, as executeOperations is mocked.
 */
const mockNode = (answer: () => Promise<unknown>) => {
  const simulateOperation = vi.fn(answer);
  vi.mocked(fetch).mockImplementation(async input => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/helpers/scripts/simulate_operation")) {
      return reply(200, await simulateOperation());
    }
    const known = NODE_STATE.find(([suffix]) => path.endsWith(suffix));
    return known === undefined ? reply(404, "Not found") : reply(200, known[1]);
  });
  return simulateOperation;
};

// A simulation the test answers when it wants to.
const heldNode = () => {
  const held: { answer: (response: unknown) => void } = { answer: () => undefined };
  const simulateOperation = mockNode(
    async () =>
      new Promise(resolve => {
        held.answer = resolve;
      })
  );
  return { held, simulateOperation };
};

// Gives an unknown address control of the sender's tokens: signing it is not recommended.
const operatorGrant = (): Operation => ({
  ...mockContractCall(0),
  entrypoint: "update_operators",
  args: [
    {
      prim: "Left",
      args: [
        {
          prim: "Pair",
          args: [
            { string: mockImplicitAccount(0).address.pkh },
            { prim: "Pair", args: [{ string: mockImplicitAccount(5).address.pkh }, { int: "0" }] },
          ],
        },
      ],
    },
  ],
});

// A new request each time: the check runs once per request.
const dAppRequest = (
  operations: Operation[],
  requestId: SignHeaderProps["requestId"] = { sdkType: "beacon", id: "messageid" },
  verifiedOrigin?: string
): SdkSignPageProps => ({
  headerProps: {
    network: GHOSTNET,
    appName: "mockDappName",
    requestId,
    ...(verifiedOrigin === undefined ? {} : { verifiedOrigin }),
  },
  operation: {
    type: "implicit",
    sender: mockImplicitAccount(0),
    signer: mockImplicitAccount(0),
    operations,
    network: GHOSTNET,
    estimates: [executeParams({ fee: 123 })],
  },
});

describe("the checks before a dApp's operation is signed", () => {
  const store = makeStore();
  const user = userEvent.setup();

  beforeEach(() => {
    store.dispatch(networksActions.setCurrent(GHOSTNET));
    vi.spyOn(WalletClient, "respond").mockResolvedValue();
    vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);
  });

  afterEach(() => {
    vi.mocked(fetch).mockReset();
    vi.mocked(makeToolkit).mockReset();
  });

  it("signs an ordinary transfer without waiting for its preview", async () => {
    heldNode();
    vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));
    await renderInModal(<SingleSignPage {...dAppRequest([mockTezOperation(0)])} />, store);

    const pending = screen.getByRole("region", { name: "Checking what this operation does" });
    expect(pending).toHaveAttribute("aria-busy", "true");
    await act(() => user.type(screen.getByLabelText("Password"), "ThisIsAPassword"));
    const signButton = screen.getByRole("button", { name: "Confirm transaction" });
    await waitFor(() => expect(signButton).toBeEnabled());
    await act(() => user.click(signButton));

    await waitFor(() =>
      expect(WalletClient.respond).toHaveBeenCalledWith({
        type: BeaconMessageType.OperationResponse,
        id: "messageid",
        transactionHash: "ophash",
      })
    );
  });

  it("stops a signature when the risk acknowledgement is withdrawn during unlock", async () => {
    const { held, simulateOperation } = heldNode();
    const key: { unlock: (secretKey: string) => void } = { unlock: () => undefined };
    vi.mocked(useGetSecretKey).mockImplementation(
      () => async () =>
        new Promise<string>(resolve => {
          key.unlock = resolve;
        })
    );
    await renderInModal(<SingleSignPage {...dAppRequest([operatorGrant()])} />, store);
    await act(() => user.type(screen.getByLabelText("Password"), "ThisIsAPassword"));
    const signButton = screen.getByRole("button", { name: "Confirm transaction" });
    await act(() =>
      user.click(screen.getByRole("checkbox", { name: "I verified the risk and want to sign" }))
    );
    await waitFor(() => expect(signButton).toBeEnabled());

    // Withdraw the acknowledgement while the key is still being unlocked.
    await act(() => user.click(signButton));
    await waitFor(() => expect(simulateOperation).toHaveBeenCalledTimes(1));
    await act(() =>
      user.click(screen.getByRole("checkbox", { name: "I verified the risk and want to sign" }))
    );
    act(() => {
      held.answer(applied());
    });
    expect(
      await screen.findByRole("region", { name: "Signing this is not recommended" })
    ).toBeVisible();
    act(() => {
      key.unlock("secretKey");
    });

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ description: SIGNING_HELD_BY_CHECK })
      )
    );
    expect(executeOperations).not.toHaveBeenCalled();
    expect(WalletClient.respond).not.toHaveBeenCalled();
    expect(signButton).toBeDisabled();
    await act(() =>
      user.click(screen.getByRole("checkbox", { name: "I verified the risk and want to sign" }))
    );
    expect(signButton).toBeEnabled();
  });

  it("says why a Ledger signature was held back, without the advice to reconnect the Ledger", async () => {
    const { held, simulateOperation } = heldNode();
    const device: { connect: () => void } = { connect: () => undefined };
    vi.mocked(makeToolkit).mockImplementation(
      async () =>
        new Promise(resolve => {
          device.connect = () => resolve({} as Awaited<ReturnType<typeof makeToolkit>>);
        })
    );
    const ledger = mockLedgerAccount(0);
    const ledgerOperation: EstimatedAccountOperations = {
      type: "implicit",
      sender: ledger,
      signer: ledger,
      operations: [operatorGrant()],
      network: GHOSTNET,
      estimates: [executeParams({ fee: 123 })],
    };
    await renderInModal(<SingleSignPage {...dAppRequest([])} operation={ledgerOperation} />, store);
    const signButton = screen.getByRole("button", { name: "Confirm transaction" });
    await act(() =>
      user.click(screen.getByRole("checkbox", { name: "I verified the risk and want to sign" }))
    );
    await waitFor(() => expect(signButton).toBeEnabled());

    // Withdraw the acknowledgement while the Ledger is still connecting.
    await act(() => user.click(signButton));
    await waitFor(() => expect(simulateOperation).toHaveBeenCalledTimes(1));
    await act(() =>
      user.click(screen.getByRole("checkbox", { name: "I verified the risk and want to sign" }))
    );
    act(() => {
      held.answer(applied());
    });
    await screen.findByRole("region", { name: "Signing this is not recommended" });
    act(() => {
      device.connect();
    });

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ description: SIGNING_HELD_BY_CHECK })
      )
    );
    expect(executeOperations).not.toHaveBeenCalled();
    expect(WalletClient.respond).not.toHaveBeenCalled();
  });

  it("asks the network once, however the fee and the password are edited", async () => {
    const simulateOperation = mockNode(async () => Promise.resolve(applied("-1000000")));
    await renderInModal(<SingleSignPage {...dAppRequest([mockTezOperation(0)])} />, store);

    expect(await screen.findByRole("region", { name: "No problems found" })).toBeVisible();
    expect(screen.getByRole("list", { name: "Balance changes" })).toHaveTextContent(
      `You send1 ${TEZ}`
    );
    // Beacon vouches for no site.
    expect(screen.getByText(/can't confirm which site sent this request/)).toBeVisible();
    await act(() => user.click(screen.getByRole("button", { name: "Advanced" })));
    await act(() => user.clear(screen.getByLabelText("Fee")));
    await act(() => user.type(screen.getByLabelText("Fee"), "0.5"));
    await act(() => user.type(screen.getByLabelText("Password"), "ThisIsAPassword"));

    expect(simulateOperation).toHaveBeenCalledTimes(1);
  });

  it("checks the site WalletConnect verified", async () => {
    mockNode(async () => Promise.resolve(applied("-1000000")));
    const walletConnect = { sdkType: "walletconnect", id: 123, topic: "mockTopic" } as const;
    await renderInModal(
      <SingleSignPage {...dAppRequest([mockTezOperation(0)], walletConnect, "mydapp.com")} />,
      store
    );

    expect(await screen.findByText(/The site that sent this request is verified/)).toBeVisible();
  });
});

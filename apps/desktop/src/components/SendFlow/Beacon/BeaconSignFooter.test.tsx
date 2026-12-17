import {
  BeaconMessageType,
  NetworkType,
  type OperationRequestOutput,
} from "@ecadlabs/beacon-wallet";
import { SIGNING_HELD_BY_CHECK } from "@maroni/components";
import {
  type EstimatedAccountOperations,
  type Operation,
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
import { makeStore, mockToast, networksActions } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, makeToolkit } from "@maroni/tezos";

import { BatchSignPage } from "./BatchSignPage";
import { BeaconSignPage } from "./BeaconSignPage";
import { act, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";

// The sign button's own toolkit, to hold a Ledger while it connects. The check's simulation does
// not use this one: it reaches the node through the stubbed fetch.
vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  makeToolkit: vi.fn(),
}));

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  executeOperations: vi.fn(),
}));

const message = {
  id: "messageid",
  type: BeaconMessageType.OperationRequest,
  network: { type: NetworkType.MAINNET },
  appMetadata: { name: "mockDappName" },
} as OperationRequestOutput;

// A new request each time: the check runs once per request.
const request = (...operations: Operation[]): EstimatedAccountOperations => ({
  type: "implicit",
  sender: mockImplicitAccount(0),
  signer: mockImplicitAccount(0),
  operations,
  network: MAINNET,
  estimates: operations.map(() => executeParams({ fee: 123 })),
});

// What the node answers to the reads before a simulation: the sender is revealed, on mainnet.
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
  ["/chain_id", "NetXdQprcVkpaWU"],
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

// The node's answer to a simulation that applies the operation and changes no balance.
const APPLIED = {
  contents: [{ kind: "transaction", metadata: { operation_result: { status: "applied" } } }],
};

/**
 * Stands in for the node the check's simulation talks to, over the app's fetch. The simulation
 * is answered with `simulation`, by default at once. Returns the requests, to count the
 * simulations.
 */
const stubNode = (simulation: () => Promise<unknown> = () => Promise.resolve(APPLIED)) => {
  const requests: string[] = [];
  vi.mocked(fetch).mockImplementation(input => {
    const path = new URL(String(input)).pathname;
    requests.push(path);
    if (path.endsWith("/helpers/scripts/simulate_operation")) {
      return simulation().then(answer => reply(200, answer));
    }
    const known = NODE_STATE.find(([suffix]) => path.endsWith(suffix));
    return Promise.resolve(known === undefined ? reply(404, "Not found") : reply(200, known[1]));
  });
  return requests;
};

const simulationsIn = (requests: string[]) =>
  requests.filter(path => path.endsWith("/simulate_operation")).length;

// Gives an unknown address control of the sender's tokens: signing it is not recommended.
const grant: Operation = {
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
};

// Each page a dApp's operation request can open, by the kind of its operation.
const singleOperations: [string, Operation][] = [
  ["tez", mockTezOperation(0)],
  ["contract_call", mockContractCall(0)],
  ["delegation", mockDelegationOperation(0)],
  ["undelegation", mockUndelegationOperation(0)],
  [
    "contract_origination",
    // The smallest contract: takes unit, stores unit, does nothing.
    mockContractOrigination(0, { prim: "Unit" }, [
      { prim: "parameter", args: [{ prim: "unit" }] },
      { prim: "storage", args: [{ prim: "unit" }] },
      {
        prim: "code",
        args: [[{ prim: "CDR" }, { prim: "NIL", args: [{ prim: "operation" }] }, { prim: "PAIR" }]],
      },
    ]),
  ],
  ["stake", mockStakeOperation(0)],
  ["unstake", mockUnstakeOperation(0)],
  ["finalize_unstake", mockFinalizeUnstakeOperation(0)],
];

describe("<BeaconSignFooter />", () => {
  const store = makeStore();

  beforeEach(() => {
    store.dispatch(networksActions.setCurrent(MAINNET));
  });

  afterEach(() => {
    vi.mocked(fetch).mockReset();
    vi.mocked(makeToolkit).mockReset();
  });

  it.each(singleOperations)("checks a %s request before it is signed", async (_, operation) => {
    const requests = stubNode();
    render(<BeaconSignPage message={message} operation={request(operation)} />, { store });

    const card = screen.getByTestId("what-changes");
    expect(
      card.compareDocumentPosition(screen.getByRole("button", { name: "Confirm Transaction" }))
    )
      // The card is above the sign button.
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() =>
      expect(screen.getByTestId("what-changes")).not.toHaveAttribute("aria-busy")
    );
    expect(simulationsIn(requests)).toBe(1);
  });

  it("checks a batch request before it is signed, and shows what it changes", async () => {
    stubNode();
    render(
      <BatchSignPage
        message={message}
        operation={request(mockTezOperation(0), mockDelegationOperation(0))}
      />,
      { store }
    );

    expect(await screen.findByRole("region", { name: "No problems found" })).toBeVisible();
    // Beacon vouches for no site.
    expect(screen.getByText(/can't confirm which site sent this request/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Submit Batch" })).toBeInTheDocument();
  });

  it("keeps Sign disabled for an operator grant to an unknown address until the risk is acknowledged", async () => {
    const user = userEvent.setup();
    stubNode();
    render(<BeaconSignPage message={message} operation={request(grant)} />, { store });

    expect(
      await screen.findByRole("region", { name: "Signing this is not recommended" })
    ).toBeVisible();
    await act(() => user.type(screen.getByLabelText("Password"), "Password"));
    const sign = screen.getByRole("button", { name: "Confirm Transaction" });
    expect(sign).toBeDisabled();

    await act(() =>
      user.click(screen.getByRole("checkbox", { name: "I verified the risk and want to sign" }))
    );
    expect(sign).toBeEnabled();
  });

  it("says why a Ledger signature was held back, without the advice to reconnect the Ledger", async () => {
    const user = userEvent.setup();
    const node: { answer: () => void } = { answer: () => undefined };
    const requests = stubNode(
      () =>
        new Promise(resolve => {
          node.answer = () => resolve(APPLIED);
        })
    );
    const device: { connect: () => void } = { connect: () => undefined };
    vi.mocked(makeToolkit).mockImplementation(
      () =>
        new Promise(resolve => {
          device.connect = () => resolve({} as Awaited<ReturnType<typeof makeToolkit>>);
        })
    );
    const ledger = mockLedgerAccount(0);
    render(
      <BeaconSignPage
        message={message}
        operation={{
          type: "implicit",
          sender: ledger,
          signer: ledger,
          operations: [grant],
          network: MAINNET,
          estimates: [executeParams({ fee: 123 })],
        }}
      />,
      { store }
    );

    // Withdraw the acknowledgement while the Ledger is still connecting.
    await act(() =>
      user.click(screen.getByRole("checkbox", { name: "I verified the risk and want to sign" }))
    );
    await act(() => user.click(screen.getByRole("button", { name: "Confirm Transaction" })));
    await act(() =>
      user.click(screen.getByRole("checkbox", { name: "I verified the risk and want to sign" }))
    );
    await waitFor(() => expect(simulationsIn(requests)).toBe(1));
    act(() => node.answer());
    await screen.findByRole("region", { name: "Signing this is not recommended" });
    act(() => device.connect());

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ description: SIGNING_HELD_BY_CHECK })
      )
    );
    expect(executeOperations).not.toHaveBeenCalled();
  });
});

import {
  BeaconMessageType,
  NetworkType,
  type OperationRequestOutput,
} from "@ecadlabs/beacon-wallet";
import {
  type EstimatedAccountOperations,
  type Operation,
  mockContractCall,
  mockContractOrigination,
  mockDelegationOperation,
  mockFinalizeUnstakeOperation,
  mockImplicitAccount,
  mockStakeOperation,
  mockTezOperation,
  mockUndelegationOperation,
  mockUnstakeOperation,
} from "@maroni/core";
import { makeStore, networksActions } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET } from "@maroni/tezos";

import { BatchSignPage } from "./BatchSignPage";
import { BeaconSignPage } from "./BeaconSignPage";
import { act, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";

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

/**
 * Stands in for the node the check's simulation talks to, over the app's fetch: it applies the
 * operation and changes no balance. Returns the requests, to count the simulations.
 */
const stubNode = () => {
  const requests: string[] = [];
  vi.mocked(fetch).mockImplementation(input => {
    const path = new URL(String(input)).pathname;
    requests.push(path);
    if (path.endsWith("/helpers/scripts/simulate_operation")) {
      return Promise.resolve(
        reply(200, {
          contents: [
            { kind: "transaction", metadata: { operation_result: { status: "applied" } } },
          ],
        })
      );
    }
    const known = NODE_STATE.find(([suffix]) => path.endsWith(suffix));
    return Promise.resolve(known === undefined ? reply(404, "Not found") : reply(200, known[1]));
  });
  return requests;
};

const simulationsIn = (requests: string[]) =>
  requests.filter(path => path.endsWith("/simulate_operation")).length;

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
                {
                  prim: "Pair",
                  args: [{ string: mockImplicitAccount(5).address.pkh }, { int: "0" }],
                },
              ],
            },
          ],
        },
      ],
    };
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
});

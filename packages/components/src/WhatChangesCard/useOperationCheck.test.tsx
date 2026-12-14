import { type QueryClient } from "@tanstack/react-query";
import {
  type ContractCall,
  type EstimatedAccountOperations,
  type Operation,
  makeAccountOperations,
  mockImplicitAccount,
} from "@maroni/core";
import {
  addTestAccount,
  contactsActions,
  makeQueryClient,
  makeStore,
  queryKeys,
} from "@maroni/state";
import {
  GHOSTNET,
  MAINNET,
  TEZ,
  makeToolkit,
  mockContractAddress,
  mockImplicitAddress,
} from "@maroni/tezos";
import { type TzktCombinedOperation } from "@maroni/tzkt";

import { type OperationCheck, OperationCheckCard, useOperationCheck } from "./useOperationCheck";
import { act, render, screen, userEvent, waitFor } from "../testUtils";

vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  makeToolkit: vi.fn(),
}));

const sender = mockImplicitAccount(0);
const me = sender.address.pkh;
const friend = mockImplicitAddress(1).pkh;
const stranger = mockImplicitAddress(5).pkh;
const token = mockContractAddress(0);

const ACKNOWLEDGEMENT = "I verified the risk and want to sign";
const UNLIMITED = "340282366920938463463374607431768211456"; // 2^128

// A fresh request each time: the check runs once per request.
const request = (...operations: Operation[]): EstimatedAccountOperations => ({
  ...makeAccountOperations(sender, sender, operations),
  network: GHOSTNET,
  estimates: [],
});

const sendTo = (pkh: string): Operation => ({
  type: "tez",
  amount: "1000000",
  recipient: { type: "implicit", pkh },
});

const call = (entrypoint: string, args: ContractCall["args"]): ContractCall => ({
  type: "contract_call",
  contract: token,
  amount: "0",
  entrypoint,
  args,
});

const grantOperator = (operator: string) =>
  call("update_operators", [
    {
      prim: "Left",
      args: [
        {
          prim: "Pair",
          args: [{ string: me }, { prim: "Pair", args: [{ string: operator }, { int: "0" }] }],
        },
      ],
    },
  ]);

const approve = (spender: string, value: string) =>
  call("approve", { prim: "Pair", args: [{ string: spender }, { int: value }] });

const lookalikeOf = (pkh: string) => `${pkh.slice(0, 5)}${"x".repeat(27)}${pkh.slice(-4)}`;

// What the node answers to a simulation that applies, with the change to the sender's tez.
const applied = (mutez?: string) => ({
  contents: [
    {
      kind: "transaction",
      metadata: {
        operation_result: {
          status: "applied",
          balance_updates:
            mutez === undefined ? [] : [{ kind: "contract", contract: me, change: mutez }],
        },
      },
    },
  ],
});

type Toolkit = Awaited<ReturnType<typeof makeToolkit>>;

/**
 * Stands in for the node at the boundary the check uses: the toolkit it makes. Everything but the
 * answer to the simulation is a fixed stub; returns the simulation, to count the requests.
 */
const mockNode = (answer: () => Promise<unknown>) => {
  const simulateOperation = vi.fn(answer);
  const node = {
    prepare: {
      batch: vi.fn(async () =>
        Promise.resolve({ opOb: { branch: "BLockHash", contents: [], protocol: "Pt" }, counter: 1 })
      ),
      toForge: vi.fn(() => ({ branch: "BLockHash", contents: [] })),
    },
    rpc: { getChainId: vi.fn(async () => Promise.resolve("NetXnHfVqm9iesp")), simulateOperation },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only what a simulation uses
  vi.mocked(makeToolkit).mockResolvedValue(node as unknown as Toolkit);
  return simulateOperation;
};

// A sign page as the apps build it: the card, and a sign button that obeys its gate.
const SignPage = ({
  operations,
  onSign,
  onCheck,
  verifiedOrigin,
}: {
  operations: EstimatedAccountOperations;
  onSign: () => void;
  onCheck?: (check: OperationCheck) => void;
  verifiedOrigin?: string;
}) => {
  const operationCheck = useOperationCheck({ operations, verifiedOrigin });
  onCheck?.(operationCheck);
  return (
    <>
      <OperationCheckCard operationCheck={operationCheck} />
      <button
        disabled={operationCheck.isSigningGated}
        onClick={() => {
          if (!operationCheck.isSigningGatedNow()) {
            onSign();
          }
        }}
        type="button"
      >
        Sign
      </button>
    </>
  );
};

// The user owns the sender and has saved Alice as a contact.
const renderPage = (
  operations: EstimatedAccountOperations,
  queryClient: QueryClient = makeQueryClient()
) => {
  const store = makeStore();
  addTestAccount(store, sender);
  store.dispatch(contactsActions.upsert({ name: "Alice", pkh: friend, network: undefined }));
  const onSign = vi.fn<() => void>();
  return {
    ...render(<SignPage onSign={onSign} operations={operations} />, { store, queryClient }),
    onSign,
  };
};

// A simulation the test answers when it wants to.
const heldAnswer = () => {
  const held: { answer: (response: unknown) => void } = { answer: () => undefined };
  const simulateOperation = mockNode(
    async () =>
      new Promise(resolve => {
        held.answer = resolve;
      })
  );
  return { held, simulateOperation };
};

describe("useOperationCheck", () => {
  it("shows what a plain transfer sends, and signs without a confirmation", async () => {
    const user = userEvent.setup();
    const simulateOperation = mockNode(async () => Promise.resolve(applied("-1000000")));
    const { onSign } = renderPage(request(sendTo(friend)));

    expect(await screen.findByRole("region", { name: "No problems found" })).toBeVisible();
    expect(screen.getByRole("list", { name: "Balance changes" })).toHaveTextContent(
      `You send1 ${TEZ}`
    );
    // The limits of an operation check, and that Beacon-like requests name no verified site.
    expect(screen.getByText(/The result on chain can differ from this preview\./)).toBeVisible();
    expect(screen.getByText(/can't confirm which site sent this request/)).toBeVisible();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    await act(async () => user.click(screen.getByRole("button", { name: "Sign" })));
    expect(onSign).toHaveBeenCalledTimes(1);
    expect(simulateOperation).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an operator grant", grantOperator(stranger), "Gives another address control of your tokens"],
    [
      "an unlimited allowance",
      approve(stranger, UNLIMITED),
      "Lets another address spend all of your tokens",
    ],
  ])(
    "holds signing back for %s to an unknown address until the risk is acknowledged",
    async (_, operation, finding) => {
      const user = userEvent.setup();
      mockNode(async () => Promise.resolve(applied()));
      const { onSign } = renderPage(request(operation));

      expect(
        await screen.findByRole("region", { name: "Signing this is not recommended" })
      ).toBeVisible();
      expect(screen.getByText(`High risk: ${finding}`)).toBeVisible();
      const sign = screen.getByRole("button", { name: "Sign" });
      expect(sign).toBeDisabled();

      await act(async () => user.click(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })));
      expect(sign).toBeEnabled();
      await act(async () => user.click(sign));
      expect(onSign).toHaveBeenCalledTimes(1);
    }
  );

  it("names the saved contact that a recipient imitates", async () => {
    mockNode(async () => Promise.resolve(applied("-1000000")));
    renderPage(request(sendTo(lookalikeOf(friend))));

    expect(
      await screen.findByText(
        "High risk: This address looks like one you know, but is a different one"
      )
    ).toBeVisible();
    expect(screen.getByText(new RegExp(`like Alice \\(${friend}\\)`))).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign" })).toBeDisabled();
  });

  it("compares recipients with the addresses the user sent to, from the activity the app holds", async () => {
    mockNode(async () => Promise.resolve(applied("-1000000")));
    const sent: TzktCombinedOperation = {
      type: "transaction",
      id: 1,
      level: 1,
      hash: "op",
      counter: 1,
      status: "applied",
      sender: { address: me },
      target: { address: stranger },
      amount: 1,
      timestamp: "2026-01-01T00:00:00Z",
    };
    const queryClient = makeQueryClient();
    queryClient.setQueryData(queryKeys.operations(GHOSTNET, [me]), {
      pages: [[sent]],
      pageParams: [{}],
    });
    renderPage(request(sendTo(lookalikeOf(stranger))), queryClient);

    expect(
      await screen.findByText(
        "High risk: This address looks like one you know, but is a different one"
      )
    ).toBeVisible();
  });

  it.each([
    ["trusts", "the request's network", GHOSTNET, "No problems found"],
    [
      "does not trust",
      "only the network the app shows",
      MAINNET,
      "Signing this is not recommended",
    ],
  ])("%s the user's multisig account on %s", async (_, __, network, verdict) => {
    mockNode(async () => Promise.resolve(applied()));
    const multisig = mockContractAddress(3);
    const queryClient = makeQueryClient();
    queryClient.setQueryData(queryKeys.multisigs(network), [{ address: multisig }]);
    // The app shows mainnet; the request is for Ghostnet.
    renderPage(request(grantOperator(multisig.pkh)), queryClient);

    expect(await screen.findByRole("region", { name: verdict })).toBeVisible();
  });

  it("says that the operation could not be simulated, and keeps what was found without it", async () => {
    mockNode(async () => Promise.reject(new Error("node unreachable")));
    renderPage(request(grantOperator(stranger)));

    expect(
      await screen.findByText("Caution: The effect of this operation could not be previewed")
    ).toBeVisible();
    expect(
      screen.getByText("High risk: Gives another address control of your tokens")
    ).toBeVisible();
    expect(screen.queryByRole("list", { name: "Balance changes" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign" })).toBeDisabled();
  });

  it("gates a local risk before simulation and preserves its acknowledgement when the preview arrives", async () => {
    const user = userEvent.setup();
    const { held, simulateOperation } = heldAnswer();
    const { onSign } = renderPage(request(grantOperator(stranger)));

    expect(screen.getByRole("region", { name: "Signing this is not recommended" })).toBeVisible();
    expect(screen.getByText("Previewing balance changes")).toBeVisible();
    const sign = screen.getByRole("button", { name: "Sign" });
    expect(sign).toBeDisabled();
    await act(async () => user.click(sign));
    expect(onSign).not.toHaveBeenCalled();
    await act(async () => user.click(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })));
    expect(sign).toBeEnabled();
    await waitFor(() => expect(simulateOperation).toHaveBeenCalledTimes(1));
    act(() => held.answer(applied()));
    await waitFor(() =>
      expect(screen.queryByText("Previewing balance changes")).not.toBeInTheDocument()
    );
    expect(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })).toBeChecked();
    expect(sign).toBeEnabled();
  });

  it("allows an ordinary transfer while the preview is pending", async () => {
    const user = userEvent.setup();
    const { held, simulateOperation } = heldAnswer();
    const { onSign } = renderPage(request(sendTo(friend)));
    expect(screen.getByRole("region", { name: "Checking what this operation does" })).toBeVisible();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await act(async () => user.click(screen.getByRole("button", { name: "Sign" })));
    expect(onSign).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(simulateOperation).toHaveBeenCalledTimes(1));
    await act(() => {
      held.answer(applied());
    });
    await screen.findByRole("region", { name: "No problems found" });
  });

  it("resets acknowledgement immediately for a different request", async () => {
    const user = userEvent.setup();
    mockNode(async () => Promise.resolve(applied()));
    const { rerender } = renderPage(request(grantOperator(stranger)));
    await act(async () => user.click(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })));
    expect(screen.getByRole("button", { name: "Sign" })).toBeEnabled();
    rerender(
      <SignPage
        operations={request(grantOperator(mockImplicitAddress(6).pkh))}
        onSign={vi.fn<() => void>()}
      />
    );
    expect(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Sign" })).toBeDisabled();
  });

  it("does not restore an acknowledgement after the local risk changes", async () => {
    const user = userEvent.setup();
    const { held, simulateOperation } = heldAnswer();
    const { store } = renderPage(request(grantOperator(stranger)));
    await act(async () => user.click(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })));
    act(() => {
      store.dispatch(contactsActions.upsert({ name: "Bob", pkh: stranger, network: undefined }));
    });
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    act(() => {
      store.dispatch(contactsActions.remove(stranger));
    });
    expect(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Sign" })).toBeDisabled();
    await waitFor(() => expect(simulateOperation).toHaveBeenCalledTimes(1));
    await act(() => {
      held.answer(applied());
    });
  });

  it("gates at submit immediately and rejects a handler for a replaced request", async () => {
    mockNode(async () => Promise.resolve(applied()));
    let guard: () => boolean = vi.fn<() => boolean>();
    const operations = request(grantOperator(stranger));
    const { rerender } = render(
      <SignPage
        operations={operations}
        onSign={vi.fn<() => void>()}
        onCheck={check => {
          guard = check.isSigningGatedNow;
        }}
      />
    );
    expect(guard()).toBe(true);
    const stale = guard;
    rerender(
      <SignPage
        operations={request(sendTo(friend))}
        onSign={vi.fn<() => void>()}
        onCheck={check => {
          guard = check.isSigningGatedNow;
        }}
      />
    );
    expect(guard()).toBe(false);
    expect(stale()).toBe(true);
    await screen.findByRole("region", { name: "No problems found" });
  });

  it("keeps the local risk gate and acknowledgement when loading the preview fails", async () => {
    const user = userEvent.setup();
    const preview = await import("./checkOperationToSign");
    const failed = vi
      .spyOn(preview, "checkOperationToSign")
      .mockRejectedValueOnce(new Error("preview unavailable"));
    try {
      renderPage(request(grantOperator(stranger)));
      await act(async () => user.click(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })));
      expect(await screen.findByText("The balance preview could not finish.")).toBeVisible();
      expect(screen.queryByText("Previewing balance changes")).not.toBeInTheDocument();
      expect(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })).toBeChecked();
      expect(screen.getByRole("button", { name: "Sign" })).toBeEnabled();
      await act(async () => user.click(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })));
      expect(screen.getByRole("button", { name: "Sign" })).toBeDisabled();
    } finally {
      failed.mockRestore();
    }
  });

  it("resets acknowledgement and rejects an old submit handler when the verified origin changes", async () => {
    mockNode(async () => Promise.resolve(applied()));
    const user = userEvent.setup();
    const operations = request(grantOperator(stranger));
    let guard: () => boolean = vi.fn<() => boolean>();
    const { rerender } = render(
      <SignPage
        operations={operations}
        verifiedOrigin="https://first.example"
        onSign={vi.fn<() => void>()}
        onCheck={check => {
          guard = check.isSigningGatedNow;
        }}
      />
    );
    await act(async () => user.click(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })));
    const stale = guard;
    expect(stale()).toBe(false);
    rerender(
      <SignPage
        operations={operations}
        verifiedOrigin="https://second.example"
        onSign={vi.fn<() => void>()}
        onCheck={check => {
          guard = check.isSigningGatedNow;
        }}
      />
    );
    expect(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })).not.toBeChecked();
    expect(guard()).toBe(true);
    expect(stale()).toBe(true);
    await waitFor(() =>
      expect(screen.queryByText("Previewing balance changes")).not.toBeInTheDocument()
    );
  });

  it("asks the network once per request, however often the page renders", async () => {
    const user = userEvent.setup();
    const simulateOperation = mockNode(async () => Promise.resolve(applied()));
    const operations = request(grantOperator(stranger));
    const { rerender, store } = renderPage(operations);

    await screen.findByRole("region", { name: "Signing this is not recommended" });
    rerender(<SignPage onSign={vi.fn<() => void>()} operations={operations} />);
    act(() => {
      store.dispatch(
        contactsActions.upsert({ name: "Bob", pkh: mockImplicitAddress(8).pkh, network: undefined })
      );
    });
    await act(async () => user.click(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })));
    await act(async () => user.click(screen.getByRole("checkbox", { name: ACKNOWLEDGEMENT })));

    expect(simulateOperation).toHaveBeenCalledTimes(1);
  });

  it("does not ask the network when the page closes before the check has started", async () => {
    const simulateOperation = mockNode(async () => Promise.resolve(applied()));
    const { unmount } = renderPage(request(sendTo(friend)));

    unmount();
    // Long enough for the check to load and, had the page stayed open, to finish.
    const open = renderPage(request(sendTo(friend)));
    await screen.findByRole("region", { name: "No problems found" });
    open.unmount();

    expect(simulateOperation).toHaveBeenCalledTimes(1);
  });
});

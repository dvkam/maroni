import { Modal } from "@maroni/components/ui";
import { WrongPasswordError } from "@maroni/crypto";
import {
  type EstimatedAccountOperations,
  type Operation,
  type TezTransfer,
  type Token,
  executeOperations,
  makeAccountOperations,
  mockMnemonicAccount,
  mockMultisigAccount,
  operationsToWalletParams,
} from "@maroni/core";
import {
  type MaroniStore,
  type TokensMap,
  addTestAccount,
  batchesActions,
  makeQueryClient,
  makeStore,
  networksActions,
  queryKeys,
  useGetSecretKey,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import {
  MAINNET,
  SHADOWNET,
  makeToolkit,
  mockContractAddress,
  mockImplicitAddress,
  prettyTezAmount,
} from "@maroni/tezos";
import { type QueryClient } from "@tanstack/react-query";
import { OpKind } from "@taquito/rpc";
import { TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";

import { SignPage } from "./SignPage";
import { act, render, screen, userEvent, waitFor, within } from "../../../testUtils";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  executeOperations: vi.fn(),
}));

vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  makeToolkit: vi.fn(),
}));

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useGetSecretKey: vi.fn(),
}));

const PASSWORD = "ThisIsAPassword";

const account = mockMnemonicAccount(0);
const otherAccount = mockMnemonicAccount(1);
const recipient = mockImplicitAddress(5);

const transfers: TezTransfer[] = [
  { type: "tez", amount: "1000000", recipient },
  { type: "tez", amount: "2000000", recipient },
];

const estimated: EstimatedAccountOperations = {
  ...makeAccountOperations(account, account, transfers),
  network: MAINNET,
  estimates: [executeParams({ fee: 300 }), executeParams({ fee: 400 })],
};

const queuedOn = (store: MaroniStore, pkh: string) =>
  store.getState().batches[MAINNET.name]?.find(batch => batch.sender.address.pkh === pkh);

const confirm = async (password: string) => {
  const user = userEvent.setup();
  await act(() => user.type(screen.getByLabelText("Password"), password));
  const signButton = screen.getByRole("button", { name: "Confirm transaction" });
  await waitFor(() => expect(signButton).toBeEnabled());
  await act(() => user.click(signButton));
};

describe("<SignPage /> of a batch", () => {
  const toolkit = new TezosToolkit(MAINNET.rpcUrl);
  let store: MaroniStore;

  beforeEach(() => {
    store = makeStore();
    addTestAccount(store, account);
    addTestAccount(store, otherAccount);
    // The batch the page was opened for, and another account's, which signing leaves alone.
    store.dispatch(
      batchesActions.add({
        operations: makeAccountOperations(account, account, transfers),
        network: MAINNET,
      })
    );
    store.dispatch(
      batchesActions.add({
        operations: makeAccountOperations(otherAccount, otherAccount, [transfers[0]!]),
        network: MAINNET,
      })
    );
    vi.mocked(useGetSecretKey).mockImplementation(
      () => async (_account, password) =>
        password === PASSWORD ? "secretKey" : Promise.reject(new WrongPasswordError(null, 0))
    );
    vi.mocked(makeToolkit).mockResolvedValue(toolkit);
    render(
      <Modal isOpen={true} onClose={() => {}}>
        <SignPage operations={estimated} />
      </Modal>,
      { store }
    );
  });

  it("shows what is signed, in queue order, with the total fee and the network", () => {
    expect(screen.getByTestId("sign-network")).toHaveTextContent("Network:Mainnet");
    // An ordinary account's batch runs in the order it was queued.
    expect(screen.getByText("2 operations, in this order")).toBeVisible();
    expect(screen.getByTestId("fee")).toHaveTextContent("0.000700 XTZ");
    expect(screen.getAllByRole("listitem").map(item => item.textContent)).toEqual([
      `Send 1.000000 XTZ to ${recipient.pkh}`,
      `Send 2.000000 XTZ to ${recipient.pkh}`,
    ]);
  });

  it("signs both operations as one, on the network they were estimated on, and clears the batch", async () => {
    vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);
    // Another network is selected while the page is open.
    await act(() => store.dispatch(networksActions.setCurrent(SHADOWNET)));

    await confirm(PASSWORD);

    await waitFor(() => expect(queuedOn(store, account.address.pkh)).toBeUndefined());
    expect(executeOperations).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        network: MAINNET,
        operations: transfers,
        estimates: estimated.estimates,
      }),
      toolkit
    );
    expect(makeToolkit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "mnemonic", network: MAINNET, account })
    );
    expect(queuedOn(store, otherAccount.address.pkh)?.operations).toHaveLength(1);
    expect(await screen.findByText("Operation submitted")).toBeVisible();
  });

  it("refuses a wrong password at the field and keeps the batch", async () => {
    await confirm("not the password");

    const field = screen.getByLabelText("Password");
    await waitFor(() => expect(field).toBeInvalid());
    expect(field).toHaveAccessibleDescription("Wrong password.");
    expect(executeOperations).not.toHaveBeenCalled();
    expect(queuedOn(store, account.address.pkh)?.operations).toEqual(transfers);
  });

  it("keeps the batch when the network does not take it", async () => {
    vi.mocked(executeOperations).mockRejectedValue(new Error("Rejected"));

    await confirm(PASSWORD);

    await waitFor(() => expect(executeOperations).toHaveBeenCalledTimes(1));
    expect(queuedOn(store, account.address.pkh)?.operations).toEqual(transfers);
    expect(screen.queryByText("Operation submitted")).not.toBeInTheDocument();
  });
});

/** The amounts of a proposal's tez transfers in the order its emitted lambda returns them. */
const executionAmounts = (prepared: EstimatedAccountOperations): string[] => {
  const [proposal] = operationsToWalletParams(prepared);
  if (proposal?.kind !== OpKind.TRANSACTION || !Array.isArray(proposal.parameter?.value)) {
    throw new Error("Expected a proposal lambda");
  }
  const amounts: string[] = [];
  let amount = "";
  for (const step of proposal.parameter.value) {
    if (Array.isArray(step) || !("prim" in step)) {
      continue;
    }
    if (step.prim === "PUSH") {
      const [type, value] = step.args ?? [];
      if (
        type &&
        !Array.isArray(type) &&
        "prim" in type &&
        type.prim === "mutez" &&
        value &&
        !Array.isArray(value) &&
        "int" in value
      ) {
        amount = value.int;
      }
    }
    // CONS puts the operation just made at the front of the list the lambda returns.
    if (step.prim === "CONS") {
      amounts.unshift(amount);
    }
  }
  return amounts;
};

describe("<SignPage /> review of a batch", () => {
  const rowsText = () =>
    within(screen.getByTestId("batch-operations"))
      .getAllByRole("listitem")
      .map(item => item.textContent);

  const renderPage = (operations: EstimatedAccountOperations, queryClient?: QueryClient) => {
    const store = makeStore();
    addTestAccount(store, account);
    render(
      <Modal isOpen={true} onClose={() => {}}>
        <SignPage operations={operations} />
      </Modal>,
      { store, queryClient }
    );
  };

  it("lists a proposal's operations in the order its lambda makes the multisig run them", () => {
    const multisig = mockMultisigAccount(1, [account.address]);
    const prepared: EstimatedAccountOperations = {
      ...makeAccountOperations(multisig, account, [
        { type: "tez", amount: "1000000", recipient },
        { type: "tez", amount: "2000000", recipient },
        { type: "tez", amount: "3000000", recipient },
      ]),
      network: MAINNET,
      estimates: [executeParams({ fee: 300 })],
    };
    const emitted = operationsToWalletParams(prepared);
    const order = executionAmounts(prepared);
    expect(order).toEqual(["3000000", "2000000", "1000000"]);

    renderPage(prepared);

    expect(screen.getByText("3 operations, in execution order")).toBeVisible();
    expect(rowsText()).toEqual(
      order.map(mutez => `Send ${prettyTezAmount(mutez)} to ${recipient.pkh}`)
    );
    const tiles = screen.getAllByTestId("address-tile");
    expect(tiles[0]).toHaveTextContent(multisig.address.pkh);
    expect(tiles[1]).toHaveTextContent(account.label);
    expect(screen.getByText("Signed by")).toBeVisible();
    // Only the page is reversed: what is signed stays as it was.
    expect(operationsToWalletParams(prepared)).toEqual(emitted);
  });

  it("shows every unit of a token amount, whatever its decimals", () => {
    const contract = mockContractAddress(3);
    const token = (tokenId: string, decimals: string, symbol: string): Token => ({
      type: "fa2",
      contract: contract.pkh,
      tokenId,
      metadata: { symbol, decimals },
    });
    const queryClient = makeQueryClient();
    queryClient.setQueryData<TokensMap>(queryKeys.tokens(MAINNET), {
      [contract.pkh]: {
        "0": token("0", "0", "WHOLE"),
        "1": token("1", "6", "SIX"),
        "2": token("2", "18", "EXACT"),
        "3": { type: "fa2", contract: contract.pkh, tokenId: "3", metadata: { symbol: "NODEC" } },
      },
    });
    const send = (tokenId: string, amount: string): Operation => ({
      type: "fa2",
      sender: account.address,
      recipient,
      contract,
      tokenId,
      amount,
    });

    renderPage(
      {
        ...makeAccountOperations(account, account, [
          send("0", "1234567"),
          send("1", "1234567"),
          send("2", "1234567890123456789"),
          send("2", "1"),
          // One token does not declare its decimals, and nothing at all is known about the other.
          send("3", "250"),
          send("7", "1234567890123456789"),
        ]),
        network: MAINNET,
        estimates: [executeParams({ fee: 300 })],
      },
      queryClient
    );

    expect(rowsText()).toEqual([
      `Send 1,234,567 WHOLE to ${recipient.pkh}`,
      `Send 1.234567 SIX to ${recipient.pkh}`,
      `Send 1.234567890123456789 EXACT to ${recipient.pkh}`,
      `Send 0.000000000000000001 EXACT to ${recipient.pkh}`,
      `Send 250 smallest units of token 3 at ${contract.pkh} to ${recipient.pkh}`,
      `Send 1234567890123456789 smallest units of token 7 at ${contract.pkh} to ${recipient.pkh}`,
    ]);
  });
});

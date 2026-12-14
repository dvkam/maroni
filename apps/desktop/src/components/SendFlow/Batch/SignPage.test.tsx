import { WrongPasswordError } from "@maroni/crypto";
import {
  type Operation,
  executeOperations,
  makeAccountOperations,
  makeMultisigApproveOrExecuteOperation,
  mockImplicitAccount,
  mockMnemonicAccount,
  mockMultisigAccount,
  mockNFTBalance,
  operationsToWalletParams,
} from "@maroni/core";
import {
  type MaroniStore,
  type TokensMap,
  addTestAccount,
  batchesActions,
  makeQueryClient,
  makeStore,
  mockToast,
  networksActions,
  queryKeys,
  useGetSecretKey,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import {
  MAINNET,
  type Network,
  SHADOWNET,
  TEZ,
  formatPkh,
  makeToolkit,
  mockContractAddress,
  mockImplicitAddress,
  parseContractPkh,
} from "@maroni/tezos";
import { OpKind } from "@taquito/rpc";
import { TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";

import { SignPage } from "./SignPage";
import { act, render, screen, userEvent, waitFor, within } from "../../../mocks/testUtils";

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

const account = mockImplicitAccount(0);
const multisig = mockMultisigAccount(1);
const operation = {
  ...makeAccountOperations(account, account, [
    makeMultisigApproveOrExecuteOperation(multisig.address, "execute", "3"),
    {
      type: "fa2",
      amount: "1",
      sender: account.address,
      recipient: mockImplicitAccount(1).address,
      contract: parseContractPkh(mockNFTBalance(1).contract),
      tokenId: mockNFTBalance(1).tokenId,
    },
  ]),
  network: MAINNET,
  estimates: [executeParams({ fee: 1234567 })],
};

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, mockMnemonicAccount(0));
});

describe("<SignPage />", () => {
  describe("fee", () => {
    it("displays the fee in tez", async () => {
      render(<SignPage initialOperations={operation} />, { store });

      await waitFor(() => expect(screen.getByTestId("fee")).toHaveTextContent(`1.234567 ${TEZ}`));
    });
  });

  describe("network", () => {
    it("names the network the batch was prepared on, not the selected one", () => {
      store.dispatch(networksActions.setCurrent(SHADOWNET));

      render(<SignPage initialOperations={operation} />, { store });

      expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*Mainnet$/);
    });
  });

  describe("number of transactions", () => {
    it("displays the correct number of transactions", async () => {
      render(<SignPage initialOperations={operation} />, { store });

      await waitFor(() => expect(screen.getByTestId("transaction-length")).toHaveTextContent("2"));
    });
  });

  describe("transaction review", () => {
    it("lists amounts and whole unknown recipient addresses in their signing order", () => {
      const first = mockImplicitAddress(5);
      const second = mockImplicitAddress(6);
      const contract = mockContractAddress(3);
      render(
        <SignPage
          initialOperations={{
            ...operation,
            operations: [
              { type: "tez", amount: "1250000", recipient: first },
              { type: "tez", amount: "2500000", recipient: second },
              {
                type: "fa2",
                amount: "5",
                sender: account.address,
                recipient: first,
                contract,
                tokenId: "9",
              },
              {
                type: "contract_call",
                contract,
                amount: "3000000",
                entrypoint: "deposit",
                args: { prim: "Unit" },
              },
            ],
          }}
        />,
        { store }
      );
      const rows = within(
        screen.getByRole("list", { name: "Operations, in this order" })
      ).getAllByRole("listitem");
      expect(rows.map(row => row.textContent)).toEqual([
        `Send 1.250000 ${TEZ} to ${first.pkh}`,
        `Send 2.500000 ${TEZ} to ${second.pkh}`,
        `Send 5 raw units of token 9 at ${formatPkh(contract.pkh)} to ${first.pkh}`,
        `Call deposit on ${contract.pkh} with 3.000000 ${TEZ}`,
      ]);
      expect(screen.queryByText("Signed by")).not.toBeInTheDocument();
    });

    it("shows a proposal in the order returned by its emitted lambda without changing the proposal", () => {
      const proposer = mockMnemonicAccount(0);
      const sender = mockMultisigAccount(1, [proposer.address]);
      const first = mockImplicitAddress(5);
      const second = mockImplicitAddress(6);
      const prepared = {
        ...makeAccountOperations(sender, proposer, [
          { type: "tez", amount: "1250000", recipient: first },
          { type: "tez", amount: "2500000", recipient: second },
        ]),
        network: MAINNET,
        estimates: operation.estimates,
      };
      const emitted = operationsToWalletParams(prepared);
      const proposal = emitted[0];
      if (proposal?.kind !== OpKind.TRANSACTION || !Array.isArray(proposal.parameter?.value)) {
        throw new Error("Expected a proposal lambda");
      }
      const executionAmounts: string[] = [];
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
        if (step.prim === "CONS") {
          executionAmounts.unshift(amount);
        }
      }
      expect(executionAmounts).toEqual(["2500000", "1250000"]);
      render(<SignPage initialOperations={prepared} />, { store });
      expect(screen.getByRole("heading", { name: "Execution order" })).toBeVisible();
      const rows = within(
        screen.getByRole("list", { name: "Operations, in this order" })
      ).getAllByRole("listitem");
      expect(rows.map(row => row.textContent)).toEqual([
        `Send 2.500000 ${TEZ} to ${second.pkh}`,
        `Send 1.250000 ${TEZ} to ${first.pkh}`,
      ]);
      expect(operationsToWalletParams(prepared)).toEqual(emitted);
      expect(prepared.operations.map(item => (item.type === "tez" ? item.amount : ""))).toEqual([
        "1250000",
        "2500000",
      ]);
    });

    it("keeps every unit of high-precision token transfers in the signing review", () => {
      const contract = mockContractAddress(3);
      const recipient = mockImplicitAddress(5);
      const queryClient = makeQueryClient();
      queryClient.setQueryData<TokensMap>(queryKeys.tokens(MAINNET), {
        [contract.pkh]: {
          "0": {
            type: "fa2",
            contract: contract.pkh,
            tokenId: "0",
            metadata: { symbol: "EXACT", decimals: "18" },
          },
          "1": {
            type: "fa2",
            contract: contract.pkh,
            tokenId: "1",
            metadata: { symbol: "TINY", decimals: "30" },
          },
        },
      });
      render(
        <SignPage
          initialOperations={{
            ...operation,
            operations: [
              {
                type: "fa2",
                sender: account.address,
                recipient,
                contract,
                tokenId: "0",
                amount: "1234567890123456789",
              },
              {
                type: "fa2",
                sender: account.address,
                recipient,
                contract,
                tokenId: "1",
                amount: "1",
              },
            ],
          }}
        />,
        { store, queryClient }
      );
      expect(screen.getByTestId("batch-operations")).toHaveTextContent(
        `Send 1.234567890123456789 EXACT to ${recipient.pkh}`
      );
      expect(screen.getByTestId("batch-operations")).toHaveTextContent(
        `Send 0.000000000000000000000000000001 TINY to ${recipient.pkh}`
      );
    });

    it("shows the sending multisig separately from the account signing its proposal", () => {
      const proposer = mockMnemonicAccount(0);
      const sender = mockMultisigAccount(1, [proposer.address]);
      render(
        <SignPage
          initialOperations={{
            ...makeAccountOperations(sender, proposer, [
              { type: "tez", amount: "1000000", recipient: mockImplicitAddress(5) },
            ]),
            network: MAINNET,
            estimates: operation.estimates,
          }}
        />,
        { store }
      );
      const tiles = screen.getAllByTestId("address-tile");
      expect(tiles[0]).toHaveTextContent(sender.address.pkh);
      expect(tiles[1]).toHaveTextContent(proposer.label);
      expect(screen.getByText("Signed by")).toBeVisible();
      expect(screen.getByRole("button", { name: "Propose Batch" })).toBeVisible();
      expect(screen.getByTestId("sign-network")).toHaveTextContent("Mainnet");
    });
  });

  describe("clearing the batch", () => {
    const signer = mockMnemonicAccount(0);
    const tez = (amount: string): Operation => ({
      type: "tez",
      amount,
      recipient: mockImplicitAddress(5),
    });
    // The same account has a batch on Mainnet and another on Shadownet.
    const mainnetBatch = makeAccountOperations(signer, signer, [tez("1000000"), tez("2000000")]);
    const shadownetBatch = makeAccountOperations(signer, signer, [tez("3000000")]);
    const getSecretKey = vi.fn();

    const queued = (network: Network) => store.getState().batches[network.name];

    beforeEach(() => {
      store.dispatch(batchesActions.add({ network: MAINNET, operations: mainnetBatch }));
      store.dispatch(batchesActions.add({ network: SHADOWNET, operations: shadownetBatch }));
      getSecretKey.mockResolvedValue("secretKey");
      vi.mocked(useGetSecretKey).mockImplementation(() => getSecretKey);
      vi.mocked(makeToolkit).mockResolvedValue(new TezosToolkit(MAINNET.rpcUrl));
    });

    // The Mainnet batch is estimated, then Shadownet is selected while the page is open.
    const signAfterSwitchingNetwork = async () => {
      const user = userEvent.setup();
      render(
        <SignPage
          initialOperations={{
            ...mainnetBatch,
            network: MAINNET,
            estimates: [executeParams({ fee: 100 })],
          }}
        />,
        { store }
      );
      await act(() => store.dispatch(networksActions.setCurrent(SHADOWNET)));

      await act(() => user.type(screen.getByLabelText("Password"), "ThisIsAPassword"));
      const signButton = screen.getByRole("button", { name: "Submit Batch" });
      await waitFor(() => expect(signButton).toBeEnabled());
      await act(() => user.click(signButton));
    };

    it("removes the signed batch from the network it was signed on, and only that one", async () => {
      vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);

      await signAfterSwitchingNetwork();

      await waitFor(() => expect(queued(MAINNET)).toEqual([]));
      expect(vi.mocked(executeOperations).mock.calls[0]?.[0].network).toEqual(MAINNET);
      expect(queued(SHADOWNET)).toEqual([shadownetBatch]);
    });

    it("keeps every batch after a wrong password", async () => {
      getSecretKey.mockRejectedValue(new WrongPasswordError(null, Date.now()));

      await signAfterSwitchingNetwork();

      expect(await screen.findByText("Wrong password.")).toBeVisible();
      expect(executeOperations).not.toHaveBeenCalled();
      expect(queued(MAINNET)).toEqual([mainnetBatch]);
      expect(queued(SHADOWNET)).toEqual([shadownetBatch]);
    });

    it("keeps every batch when the network rejects the operation", async () => {
      vi.mocked(executeOperations).mockRejectedValue(new Error("The node rejected it"));

      await signAfterSwitchingNetwork();

      await waitFor(() => expect(mockToast).toHaveBeenCalled());
      expect(executeOperations).toHaveBeenCalledTimes(1);
      expect(queued(MAINNET)).toEqual([mainnetBatch]);
      expect(queued(SHADOWNET)).toEqual([shadownetBatch]);
    });
  });
});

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
} from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  batchesActions,
  makeStore,
  mockToast,
  networksActions,
  useGetSecretKey,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import {
  MAINNET,
  type Network,
  SHADOWNET,
  TEZ,
  makeToolkit,
  mockImplicitAddress,
  parseContractPkh,
} from "@maroni/tezos";
import { TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";

import { SignPage } from "./SignPage";
import { act, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";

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

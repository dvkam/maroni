import {
  makeAccountOperations,
  makeMultisigApproveOrExecuteOperation,
  mockImplicitAccount,
  mockMnemonicAccount,
  mockMultisigAccount,
  mockNFTBalance,
} from "@maroni/core";
import { type MaroniStore, addTestAccount, makeStore, networksActions } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, SHADOWNET, TEZ, parseContractPkh } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { render, screen, waitFor } from "../../../mocks/testUtils";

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
});

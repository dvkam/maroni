import { waitFor } from "@testing-library/react";
import {
  makeAccountOperations,
  makeMultisigApproveOrExecuteOperation,
  mockImplicitAccount,
  mockMultisigAccount,
} from "@maroni/core";
import { makeStore, networksActions } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, type Network, SHADOWNET, TEZ } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { render, screen } from "../../../mocks/testUtils";

const fixture = (network: Network = MAINNET) => {
  const account = mockImplicitAccount(0);
  const multisig = mockMultisigAccount(1);
  const operation = {
    ...makeAccountOperations(account, account, [
      makeMultisigApproveOrExecuteOperation(multisig.address, "execute", "3"),
    ]),
    network,
    estimates: [
      executeParams({
        fee: 1234567,
      }),
    ],
  };
  return (
    <SignPage actionType="approve" operation={operation} signer={account} transactionCount={1} />
  );
};

describe("<SignPage />", () => {
  describe("fee", () => {
    it("displays the fee in tez", async () => {
      render(fixture());

      await waitFor(() => expect(screen.getByTestId("fee")).toHaveTextContent(`1.234567 ${TEZ}`));
    });
  });

  describe("network", () => {
    it("names a network the user added by the name they gave it", () => {
      const localNode = { ...SHADOWNET, name: "Local node" };
      const store = makeStore();
      store.dispatch(networksActions.upsertNetwork(localNode));

      render(fixture(localNode), { store });

      expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*Local node$/);
    });
  });

  describe("number of transactions", () => {
    it("displays the correct number of transactions", async () => {
      render(fixture());

      await waitFor(() => expect(screen.getByTestId("transaction-length")).toHaveTextContent("1"));
    });
  });
});

import { Modal } from "@maroni/components/ui";
import { makeAccountOperations, mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, addTestAccount, makeStore } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, TEZ } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { render, screen, waitFor } from "../../../mocks/testUtils";
import { type SignPageProps } from "../utils";

const fixture = (props: SignPageProps) => (
  <Modal isOpen={true} onClose={() => {}}>
    <SignPage {...props} />
  </Modal>
);

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, mockMnemonicAccount(0));
});

describe("<SignPage />", () => {
  const sender = mockImplicitAccount(0);
  const operations = {
    ...makeAccountOperations(sender, mockImplicitAccount(0), [
      {
        type: "undelegation",
        sender: sender.address,
      },
    ]),
    network: MAINNET,
    estimates: [
      executeParams({
        fee: 1234567,
      }),
    ],
  };

  describe("fee", () => {
    it("displays the fee in tez", async () => {
      const props: SignPageProps = {
        operations,
        mode: "single",
        data: undefined,
      };
      render(fixture(props), { store });

      await waitFor(() => expect(screen.getByTestId("fee")).toHaveTextContent(`1.234567 ${TEZ}`));
    });
  });
});

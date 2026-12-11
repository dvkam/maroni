import { Modal } from "@maroni/components/ui";
import { makeAccountOperations, mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import { addTestAccount, makeStore, networksActions } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, SHADOWNET } from "@maroni/tezos";
import { BigNumber } from "bignumber.js";

import { SignPage } from "./SignPage";
import { render, screen } from "../../../mocks/testUtils";

describe("<SignPage /> of finalize unstake", () => {
  it("names the network the operation was prepared on, not the selected one", () => {
    const store = makeStore();
    addTestAccount(store, mockMnemonicAccount(0));
    store.dispatch(networksActions.setCurrent(SHADOWNET));
    const account = mockImplicitAccount(0);

    render(
      <Modal isOpen={true} onClose={() => {}}>
        <SignPage
          data={{ finalizableAmount: BigNumber(1000000) }}
          mode="single"
          operations={{
            ...makeAccountOperations(account, account, [
              { type: "finalize_unstake", sender: account.address },
            ]),
            network: MAINNET,
            estimates: [executeParams({ fee: 123 })],
          }}
        />
      </Modal>,
      { store }
    );

    expect(screen.getByRole("heading", { name: "Finalize" })).toBeVisible();
    expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*Mainnet$/);
  });
});

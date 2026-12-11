import { Modal } from "@maroni/components/ui";
import { type QueryClient } from "@tanstack/react-query";
import { makeAccountOperations, mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  makeQueryClient,
  makeStore,
  setBakersData,
} from "@maroni/state";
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
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  addTestAccount(store, mockMnemonicAccount(0));
});

describe("<SignPage />", () => {
  const sender = mockImplicitAccount(0);
  const operations = {
    ...makeAccountOperations(sender, mockImplicitAccount(0), [
      {
        type: "delegation",
        sender: sender.address,
        recipient: mockImplicitAccount(1).address,
      },
    ]),
    network: MAINNET,
    estimates: [executeParams({ fee: 1234567 })],
  };

  it("displays the fee in tez", async () => {
    const props: SignPageProps = {
      operations,
      mode: "single",
      data: undefined,
    };
    render(fixture(props), { store, queryClient });

    await waitFor(() => expect(screen.getByTestId("fee")).toHaveTextContent(`1.234567 ${TEZ}`));
  });

  it("displays address tile for baker", async () => {
    const baker = mockImplicitAccount(1);

    setBakersData(queryClient, MAINNET, [
      { address: baker.address.pkh, name: "baker1", stakingBalance: 1 },
    ]);

    const props: SignPageProps = {
      operations,
      mode: "single",
      data: undefined,
    };
    render(fixture(props), { store, queryClient });

    await waitFor(() =>
      expect(screen.getAllByTestId("address-tile")[1]).toHaveTextContent("baker1")
    );
  });
});

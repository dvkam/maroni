import { type TezTransfer, makeAccountOperations, mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, batchesActions, makeStore, networksActions } from "@maroni/state";
import { MAINNET, type Network, SHADOWNET, mockImplicitAddress } from "@maroni/tezos";

import { BatchCartButton } from "./BatchCartButton";
import { act, render, screen, userEvent } from "../../testUtils";

const transfers = (count: number): TezTransfer[] =>
  Array.from({ length: count }, (_, index) => ({
    type: "tez",
    amount: String(index + 1),
    recipient: mockImplicitAddress(5),
  }));

const queue = (store: MaroniStore, account: number, count: number, network: Network = MAINNET) => {
  const sender = mockMnemonicAccount(account);
  store.dispatch(
    batchesActions.add({
      operations: makeAccountOperations(sender, sender, transfers(count)),
      network,
    })
  );
};

const cartButton = () => screen.getByRole("button", { name: /^Batch, / });

describe("<BatchCartButton />", () => {
  let store: MaroniStore;

  beforeEach(() => {
    store = makeStore();
  });

  it("shows no count while nothing is queued", () => {
    render(<BatchCartButton />, { store });

    expect(cartButton()).toHaveAccessibleName("Batch, empty");
    expect(screen.queryByTestId("batch-count")).not.toBeInTheDocument();
  });

  it("counts one operation", () => {
    queue(store, 0, 1);
    render(<BatchCartButton />, { store });

    expect(cartButton()).toHaveAccessibleName("Batch, 1 operation");
    expect(screen.getByTestId("batch-count")).toHaveTextContent("1");
  });

  it("counts the operations of every account", () => {
    queue(store, 0, 2);
    queue(store, 1, 1);
    render(<BatchCartButton />, { store });

    expect(cartButton()).toHaveAccessibleName("Batch, 3 operations");
    expect(screen.getByTestId("batch-count")).toHaveTextContent("3");
  });

  it("keeps the count to two digits and says the whole number in the name", () => {
    queue(store, 0, 120);
    render(<BatchCartButton />, { store });

    expect(cartButton()).toHaveAccessibleName("Batch, 120 operations");
    expect(screen.getByTestId("batch-count")).toHaveTextContent("99+");
  });

  it("counts what is queued on the selected network", async () => {
    queue(store, 0, 2, MAINNET);
    queue(store, 0, 1, SHADOWNET);
    render(<BatchCartButton />, { store });
    expect(cartButton()).toHaveAccessibleName("Batch, 2 operations");

    await act(() => store.dispatch(networksActions.setCurrent(SHADOWNET)));
    expect(cartButton()).toHaveAccessibleName("Batch, 1 operation");

    await act(() =>
      store.dispatch(batchesActions.clear({ pkh: mockImplicitAddress(0).pkh, network: SHADOWNET }))
    );
    expect(cartButton()).toHaveAccessibleName("Batch, empty");
    expect(screen.queryByTestId("batch-count")).not.toBeInTheDocument();
  });

  it("opens the cart", async () => {
    const user = userEvent.setup();
    queue(store, 0, 1);
    render(<BatchCartButton />, { store });

    await user.click(cartButton());

    expect(await screen.findByRole("heading", { name: "Batch" })).toBeVisible();
    expect(screen.getAllByTestId("batch-row")).toHaveLength(1);
  });
});

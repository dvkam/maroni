import {
  makeAccountOperations,
  mockImplicitAccount,
  mockMnemonicAccount,
  mockTezOperation,
} from "@maroni/core";
import {
  type MaroniStore,
  addTestAccounts,
  batchesActions,
  makeStore,
  networksActions,
} from "@maroni/state";
import { MAINNET, SHADOWNET } from "@maroni/tezos";

import { BatchPage } from "./BatchPage";
import { act, render, screen, userEvent } from "../../mocks/testUtils";

let store: MaroniStore;

const queue = (index: number, network = MAINNET) =>
  store.dispatch(
    batchesActions.add({
      network,
      operations: makeAccountOperations(mockImplicitAccount(index), mockImplicitAccount(index), [
        mockTezOperation(0),
        mockTezOperation(1),
      ]),
    })
  );

beforeEach(() => {
  store = makeStore();
  addTestAccounts(store, [mockMnemonicAccount(1), mockMnemonicAccount(2), mockMnemonicAccount(3)]);
});

describe("<BatchPage />", () => {
  it("says how to add something when nothing is queued", () => {
    render(<BatchPage />, { store });

    expect(screen.getByTestId("empty-state-message")).toBeInTheDocument();
    expect(screen.getByText("Your batch is empty")).toBeVisible();
    expect(
      screen.getByText(
        "In a send form, choose Insert Into Batch, or load a CSV file. What you queue here is signed in one go."
      )
    ).toBeVisible();
    expect(screen.queryByText(/^Queued on/)).not.toBeInTheDocument();
  });

  it("describes the batch file columns without an external link", () => {
    render(<BatchPage />, { store });

    expect(
      screen.getByText(
        "Each CSV row is recipient, amount for tez, or recipient, amount, token contract, optional token ID for a token, with amounts in whole units."
      )
    ).toBeVisible();
    expect(screen.queryByText("See file specs")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("lists the batch of every account on the selected network", () => {
    queue(1);
    queue(2);
    queue(3, SHADOWNET);

    render(<BatchPage />, { store });

    expect(screen.queryByTestId("empty-state-message")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Queued on Mainnet. Each account signs its operations together, in this order."
      )
    ).toBeVisible();
    expect(screen.getAllByTestId(/batch-table/)).toHaveLength(2);
    expect(screen.getByRole("region", { name: mockImplicitAccount(1).label })).toBeVisible();

    act(() => {
      store.dispatch(networksActions.setCurrent(SHADOWNET));
    });

    expect(screen.getByText(/^Queued on Shadownet\./)).toBeVisible();
    expect(screen.getAllByTestId(/batch-table/)).toHaveLength(1);
  });

  it("keeps focus on the page when an account's last operation is removed", async () => {
    const user = userEvent.setup();
    queue(1);
    render(<BatchPage />, { store });

    await user.click(screen.getByRole("button", { name: "Remove operation 2" }));
    await user.click(screen.getByRole("button", { name: "Remove operation 1" }));

    expect(screen.getByText("Your batch is empty")).toBeVisible();
    expect(screen.getByRole("button", { name: "Load CSV file" })).toHaveFocus();
  });
});

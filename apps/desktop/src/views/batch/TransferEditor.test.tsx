import {
  type Operation,
  type TezTransfer,
  makeAccountOperations,
  mockMnemonicAccount,
} from "@maroni/core";
import { type MaroniStore, addTestAccount, batchesActions, makeStore } from "@maroni/state";
import { MAINNET, formatPkh, mockImplicitAddress } from "@maroni/tezos";

import { BatchPage } from "./BatchPage";
import { render, screen, userEvent, within } from "../../mocks/testUtils";

const account = mockMnemonicAccount(0);
const otherAccount = mockMnemonicAccount(1);
const stranger = mockImplicitAddress(5);

const tez = (amount: number): TezTransfer => ({
  type: "tez",
  amount: String(amount * 1_000_000),
  recipient: stranger,
});

const queue = (store: MaroniStore, operations: Operation[], sender = account) =>
  store.dispatch(
    batchesActions.add({
      operations: makeAccountOperations(sender, sender, operations),
      network: MAINNET,
    })
  );

const queued = (store: MaroniStore, sender = account) =>
  store
    .getState()
    .batches[MAINNET.name]?.find(batch => batch.sender.address.pkh === sender.address.pkh)
    ?.operations;

const rowTexts = () =>
  screen
    .getAllByTestId("operation")
    .map(row => within(row).getByTestId("operation-description").textContent);

const button = (name: string) => screen.getByRole("button", { name });
const editor = (position: number) =>
  screen.getByRole("form", { name: `Edit operation ${position}` });

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
  addTestAccount(store, otherAccount);
});

describe("<BatchPage /> editing a row", () => {
  it("changes a transfer's amount and recipient where the row is, and focuses its Edit button again", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1), tez(2)]);
    render(<BatchPage />, { store });

    await user.click(button("Edit operation 1"));

    const form = within(editor(1));
    expect(form.getByLabelText("Amount")).toHaveFocus();
    expect(form.getByLabelText("Amount")).toHaveValue("1");
    expect(form.getByLabelText("To")).toHaveValue(stranger.pkh);
    expect(button("Check")).toBeDisabled();
    expect(button("Submit Batch")).toBeDisabled();

    await user.clear(form.getByLabelText("Amount"));
    await user.type(form.getByLabelText("Amount"), "0.25");
    await user.clear(form.getByLabelText("To"));
    await user.type(form.getByLabelText("To"), `${otherAccount.label}{Enter}`);

    expect(queued(store)).toEqual([
      { type: "tez", amount: "250000", recipient: otherAccount.address },
      tez(2),
    ]);
    expect(rowTexts()).toEqual([
      `Send 0.250000 XTZ to ${otherAccount.label}`,
      `Send 2.000000 XTZ to ${formatPkh(stranger.pkh)}`,
    ]);
    expect(button("Edit operation 1")).toHaveFocus();
    expect(button("Edit operation 1")).toHaveAccessibleDescription(
      `Send 0.250000 XTZ to ${otherAccount.label}`
    );
  });

  it("refuses what the send form refuses, and says why next to the field", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1)]);
    render(<BatchPage />, { store });
    await user.click(button("Edit operation 1"));
    const form = within(editor(1));
    const amount = form.getByLabelText("Amount");

    await user.clear(amount);
    await user.type(amount, "-3");
    await user.tab();
    expect(form.getByText("Enter a number, like 1.5")).toBeVisible();
    expect(amount).toHaveAccessibleDescription("Enter a number, like 1.5");

    await user.clear(form.getByLabelText("To"));
    await user.type(form.getByLabelText("To"), "tz1notanaddress");
    await user.click(form.getByRole("button", { name: "Save" }));

    expect(form.getByText("Invalid address or contact name")).toBeVisible();
    expect(amount).toHaveFocus();
    expect(queued(store)).toEqual([tez(1)]);
  });

  it("cancels with Escape and edits one row of the page at a time", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1)]);
    queue(store, [tez(4)], otherAccount);
    render(<BatchPage />, { store });
    const [first, second] = screen.getAllByRole("region");

    await user.click(within(first!).getByRole("button", { name: "Edit operation 1" }));
    await user.click(within(second!).getByRole("button", { name: "Edit operation 1" }));
    expect(screen.getAllByRole("form")).toHaveLength(1);
    expect(within(second!).getByRole("form")).toBeVisible();

    await user.type(within(second!).getByLabelText("Amount"), "5");
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(queued(store, otherAccount)).toEqual([tez(4)]);
    expect(within(second!).getByRole("button", { name: "Edit operation 1" })).toHaveFocus();
  });

  it("offers Edit on transfers only", () => {
    const sender = account.address;
    queue(store, [
      tez(1),
      { type: "delegation", sender, recipient: stranger },
      { type: "undelegation", sender },
    ]);
    render(<BatchPage />, { store });

    expect(screen.getAllByRole("button", { name: /^Edit operation/ })).toEqual([
      button("Edit operation 1"),
    ]);
  });
});

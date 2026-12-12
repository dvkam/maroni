import { type MaroniUi, installMaroniUi } from "@maroni/components";
import {
  type FA2Transfer,
  type NFT,
  type Operation,
  type TezTransfer,
  type Token,
  makeAccountOperations,
  mockMnemonicAccount,
} from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  batchesActions,
  makeQueryClient,
  makeStore,
  queryKeys,
} from "@maroni/state";
import { MAINNET, formatPkh, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";
import { type QueryClient } from "@tanstack/react-query";

import { BatchCart } from "./BatchCart";
import {
  dynamicDrawerContextMock,
  renderInDrawer,
  screen,
  userEvent,
  within,
} from "../../testUtils";

const account = mockMnemonicAccount(0);
const otherAccount = mockMnemonicAccount(1);
const stranger = mockImplicitAddress(5);
const contract = mockContractAddress(0);

const tez = (amount: number): TezTransfer => ({
  type: "tez",
  amount: String(amount * 1_000_000),
  recipient: stranger,
});

const queue = (store: MaroniStore, operations: Operation[]) =>
  store.dispatch(
    batchesActions.add({
      operations: makeAccountOperations(account, account, operations),
      network: MAINNET,
    })
  );

const queued = (store: MaroniStore) => store.getState().batches[MAINNET.name]?.[0]?.operations;

const rowTexts = () =>
  screen
    .getAllByTestId("batch-row")
    .map(row => within(row).getByTestId("batch-row-description").textContent);

const button = (name: string) => screen.getByRole("button", { name });
const editor = (position: number) =>
  screen.getByRole("form", { name: `Edit operation ${position}` });

describe("<BatchCart /> editing a row", () => {
  let store: MaroniStore;
  let queryClient: QueryClient;

  beforeEach(() => {
    store = makeStore();
    queryClient = makeQueryClient();
    addTestAccount(store, account);
    addTestAccount(store, otherAccount);
  });

  it("changes a transfer's amount and recipient where the row is, and focuses its Edit button again", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1), tez(2), tez(3)]);
    await renderInDrawer(<BatchCart />, store, queryClient);

    await user.click(button("Edit operation 2"));

    const form = within(editor(2));
    const amount = form.getByLabelText("Amount");
    expect(amount).toHaveFocus();
    expect(amount).toHaveValue("2");
    expect(form.getByLabelText("To")).toHaveValue(stranger.pkh);
    // The other rows keep their buttons; the edited one shows its form instead.
    expect(screen.queryByRole("button", { name: "Move operation 2 up" })).not.toBeInTheDocument();
    expect(button("Move operation 3 up")).toBeEnabled();
    // What is typed is not in the batch yet, so neither Check nor Sign can run.
    expect(button("Check")).toBeDisabled();
    expect(button("Sign")).toBeDisabled();

    await user.clear(amount);
    await user.type(amount, "2.5");
    await user.clear(form.getByLabelText("To"));
    // A name the wallet knows, as the send form takes it.
    await user.type(form.getByLabelText("To"), `${otherAccount.label}{Enter}`);

    expect(queued(store)).toEqual([
      tez(1),
      { type: "tez", amount: "2500000", recipient: otherAccount.address },
      tez(3),
    ]);
    expect(rowTexts()).toEqual([
      `Send 1.000000 XTZ to ${formatPkh(stranger.pkh)}`,
      `Send 2.500000 XTZ to ${otherAccount.label}`,
      `Send 3.000000 XTZ to ${formatPkh(stranger.pkh)}`,
    ]);
    expect(screen.queryByRole("form", { name: "Edit operation 2" })).not.toBeInTheDocument();
    expect(button("Edit operation 2")).toHaveFocus();
    expect(button("Edit operation 2")).toHaveAccessibleDescription(
      `Send 2.500000 XTZ to ${otherAccount.label}`
    );
    expect(button("Sign")).toBeEnabled();
  });

  it("refuses what the send form refuses, says why next to the field, and keeps the batch as it was", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1)]);
    await renderInDrawer(<BatchCart />, store, queryClient);
    await user.click(button("Edit operation 1"));
    const form = within(editor(1));
    const amount = form.getByLabelText("Amount");
    const recipient = form.getByLabelText("To");

    // Nothing is said while the first value is typed, only once the field is left.
    await user.clear(amount);
    await user.type(amount, "0");
    expect(form.queryByText("Enter an amount above 0")).not.toBeInTheDocument();
    await user.tab();
    expect(form.getByText("Enter an amount above 0")).toBeVisible();
    expect(amount).toHaveAttribute("aria-invalid", "true");
    expect(amount).toHaveAccessibleDescription("Enter an amount above 0");

    // From then on the message follows every change.
    await user.type(amount, ".1234567");
    expect(form.getByText("Please enter a value with up to 6 decimal places")).toBeVisible();
    await user.clear(amount);
    await user.type(amount, "1e3");
    expect(form.getByText("Enter a number, like 1.5")).toBeVisible();

    await user.clear(recipient);
    await user.type(recipient, "nobody");
    await user.click(form.getByRole("button", { name: "Save" }));

    expect(form.getByText("Invalid address or contact name")).toBeVisible();
    // Focus goes to the first field to fix.
    expect(amount).toHaveFocus();
    expect(queued(store)).toEqual([tez(1)]);

    await user.clear(amount);
    expect(form.getByText("Amount is required")).toBeVisible();
    await user.type(amount, "4");
    expect(form.queryByText(/Amount is required|Enter a number/)).not.toBeInTheDocument();
  });

  it("cancels with Escape, leaves the batch and the cart open, and focuses the Edit button again", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1), tez(2)]);
    await renderInDrawer(<BatchCart />, store, queryClient);
    await user.click(button("Edit operation 1"));
    await user.type(within(editor(1)).getByLabelText("Amount"), "9");

    await user.keyboard("{Escape}");

    expect(queued(store)).toEqual([tez(1), tez(2)]);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(button("Edit operation 1")).toHaveFocus();
    expect(dynamicDrawerContextMock.onClose).not.toHaveBeenCalled();

    // Cancel does the same.
    await user.click(button("Edit operation 2"));
    await user.click(within(editor(2)).getByRole("button", { name: "Cancel" }));
    expect(button("Edit operation 2")).toHaveFocus();
  });

  it("edits one row at a time", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1), tez(2)]);
    await renderInDrawer(<BatchCart />, store, queryClient);

    await user.click(button("Edit operation 1"));
    await user.click(button("Edit operation 2"));

    expect(screen.getAllByRole("form")).toEqual([editor(2)]);
    expect(within(editor(2)).getByLabelText("Amount")).toHaveFocus();
  });

  it("keeps the edited row's form while another row moves", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1), tez(2), tez(3)]);
    await renderInDrawer(<BatchCart />, store, queryClient);

    await user.click(button("Edit operation 3"));
    await user.click(button("Move operation 2 up"));

    // The same row, now third still, keeps its form; its Save changes that row.
    await user.clear(within(editor(3)).getByLabelText("Amount"));
    await user.type(within(editor(3)).getByLabelText("Amount"), "7{Enter}");
    expect(queued(store)).toEqual([tez(2), tez(1), tez(7)]);
  });

  it("edits a token in its own units, an NFT in whole pieces, and nothing else", async () => {
    const user = userEvent.setup();
    const sender = account.address;
    const usdt: Token = {
      type: "fa2",
      contract: contract.pkh,
      tokenId: "0",
      metadata: { decimals: "6", symbol: "USDt" },
    };
    const nft: NFT = {
      id: 1,
      type: "nft",
      contract: contract.pkh,
      tokenId: "9",
      metadata: { name: "Sunset" },
      displayUri: "",
      totalSupply: "10",
    };
    queryClient.setQueryData(queryKeys.tokens(MAINNET), {
      [contract.pkh]: { "0": usdt, "9": nft },
    });
    const tokenTransfer = (tokenId: string, amount: string): FA2Transfer => ({
      type: "fa2",
      sender,
      recipient: stranger,
      contract,
      tokenId,
      amount,
    });
    queue(store, [
      tokenTransfer("0", "1500000"),
      tokenTransfer("9", "2"),
      { type: "delegation", sender, recipient: stranger },
      { type: "stake", sender, amount: "1000000" },
    ]);
    await renderInDrawer(<BatchCart />, store, queryClient);

    // Only transfers have an Edit button.
    expect(screen.getAllByRole("button", { name: /^Edit operation/ })).toHaveLength(2);

    await user.click(button("Edit operation 1"));
    expect(within(editor(1)).getByLabelText("Amount")).toHaveValue("1.5");
    expect(within(editor(1)).getByText("USDt")).toBeVisible();
    await user.type(within(editor(1)).getByLabelText("Amount"), "1234567");
    await user.tab();
    expect(
      within(editor(1)).getByText("Please enter a value with up to 6 decimal places")
    ).toBeVisible();
    await user.keyboard("{Escape}");

    await user.click(button("Edit operation 2"));
    const quantity = within(editor(2)).getByLabelText("Quantity");
    expect(quantity).toHaveValue("2");
    await user.clear(quantity);
    await user.type(quantity, "1.5");
    await user.tab();
    expect(within(editor(2)).getByText("Enter a whole number")).toBeVisible();
    await user.clear(quantity);
    await user.type(quantity, "3{Enter}");

    expect(queued(store)?.[1]).toEqual(tokenTransfer("9", "3"));
  });

  it("lists every control of the open form in the machine interface", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1)]);
    await renderInDrawer(<BatchCart />, store, queryClient);
    await user.click(button("Edit operation 1"));

    installMaroniUi(window);
    const api = (window as Window & { maroniApi?: MaroniUi }).maroniApi!;
    const controls = api.list().map(({ label, role }) => ({ label, role }));
    expect(controls).toEqual(
      expect.arrayContaining([
        { label: "Edit operation 1", role: "form" },
        { label: "Amount", role: "text" },
        { label: "To", role: "text" },
        { label: "Cancel", role: "button" },
        { label: "Save", role: "button" },
      ])
    );
  });
});

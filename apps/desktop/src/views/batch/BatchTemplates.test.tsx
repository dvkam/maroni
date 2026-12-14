import { batchCartTexts } from "@maroni/components";
import {
  type FA12Transfer,
  type Operation,
  type TezTransfer,
  makeAccountOperations,
  mockMnemonicAccount,
  mockMultisigAccount,
} from "@maroni/core";
import {
  type BatchTemplate,
  type MaroniStore,
  addTestAccount,
  batchTemplatesActions,
  batchesActions,
  makeQueryClient,
  makeStore,
  mockToast,
  queryKeys,
} from "@maroni/state";
import { MAINNET, formatPkh, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";

import { BatchPage } from "./BatchPage";
import { render, screen, userEvent, waitFor, within } from "../../mocks/testUtils";

const account = mockMnemonicAccount(0);
const otherAccount = mockMnemonicAccount(1);
const multisig = mockMultisigAccount(0, [account.address]);
const stranger = mockImplicitAddress(5);

const tez = (amount: number): TezTransfer => ({
  type: "tez",
  amount: String(amount * 1_000_000),
  recipient: stranger,
});

const template = (id: string, name: string, operations: Operation[]): BatchTemplate => ({
  id,
  name,
  createdAt: "2026-12-11T10:00:00.000Z",
  operations,
});

const keep = (store: MaroniStore, saved: BatchTemplate) =>
  store.dispatch(batchTemplatesActions.saveTemplate({ template: saved, network: MAINNET }));

const templates = (store: MaroniStore) => store.getState().batchTemplates[MAINNET.name] ?? [];
const batchOf = (store: MaroniStore, pkh: string) =>
  store.getState().batches[MAINNET.name]?.find(batch => batch.sender.address.pkh === pkh);

const section = () => within(screen.getByRole("region", { name: "Templates" }));
const dialog = async (title: string) =>
  within(
    (await screen.findByRole("heading", { name: title })).closest<HTMLElement>('[role="dialog"]')!
  );

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
  addTestAccount(store, otherAccount);
});

describe("<BatchPage /> templates", () => {
  // A template keeps token amounts in the token's smallest unit, so they load exactly as saved.
  it.each([
    ["a known token that declares no decimals", { metadata: {} }],
    ["a token this wallet has no record of", undefined],
  ])("loads a template with %s, its amount unchanged", async (_name, known) => {
    const user = userEvent.setup();
    const transfer: FA12Transfer = {
      type: "fa1.2",
      sender: account.address,
      recipient: stranger,
      contract: mockContractAddress(0),
      tokenId: "0",
      amount: "12000000",
    };
    const queryClient = makeQueryClient();
    if (known !== undefined) {
      queryClient.setQueryData(queryKeys.tokens(MAINNET), {
        [transfer.contract.pkh]: {
          "0": { type: "fa1.2", contract: transfer.contract.pkh, tokenId: "0", ...known },
        },
      });
    }
    keep(store, template("token", "Token", [tez(1), transfer]));
    render(<BatchPage />, { store, queryClient });

    await user.click(section().getByRole("button", { name: "Load template Token" }));
    const load = await dialog("Load template Token");
    await user.selectOptions(load.getByLabelText("Account"), account.address.pkh);
    await user.click(load.getByRole("button", { name: "Load" }));

    expect(batchOf(store, account.address.pkh)?.operations).toEqual([tez(1), transfer]);
    expect(mockToast).toHaveBeenCalledWith({
      description: `Added 2 operations from “Token” to ${account.label}.`,
      status: "success",
    });
  });

  it("says in one line that there are none yet", () => {
    render(<BatchPage />, { store });

    expect(section().getByText(batchCartTexts.noTemplates("Mainnet"))).toBeVisible();
    expect(section().queryByRole("list")).not.toBeInTheDocument();
  });

  it("saves an account's batch under a name, and says where it is kept", async () => {
    const user = userEvent.setup();
    store.dispatch(
      batchesActions.add({
        operations: makeAccountOperations(account, account, [tez(1), tez(2)]),
        network: MAINNET,
      })
    );
    render(<BatchPage />, { store });

    await user.click(screen.getByRole("button", { name: "Save as template" }));
    const save = await dialog("Save as template");
    const name = save.getByLabelText("Name");
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription(
      "The template keeps these recipients and amounts, unencrypted, with your wallet on this computer."
    );

    await user.click(save.getByRole("button", { name: "Save template" }));
    expect(save.getByText("A template needs a name.")).toBeVisible();
    await user.type(name, "Payroll{Enter}");

    expect(templates(store).map(saved => [saved.name, saved.operations])).toEqual([
      ["Payroll", [tez(1), tez(2)]],
    ]);
    expect(mockToast).toHaveBeenCalledWith({
      description: "Saved “Payroll” with 2 operations.",
      status: "success",
    });
    await waitFor(() => expect(section().getByText("Payroll")).toBeVisible());
  });

  it("loads a template into the account chosen in the dialog", async () => {
    const user = userEvent.setup();
    keep(store, template("payroll", "Payroll", [tez(1), tez(2)]));
    render(<BatchPage />, { store });

    expect(
      section().getByText(
        "Saved on Mainnet. Loading one adds its operations to the batch of the account you choose."
      )
    ).toBeVisible();
    await user.click(section().getByRole("button", { name: "Load template Payroll" }));
    const load = await dialog("Load template Payroll");
    expect(load.getByLabelText("Account")).toHaveFocus();
    await user.selectOptions(
      load.getByLabelText("Account"),
      `${otherAccount.label} (${formatPkh(otherAccount.address.pkh)})`
    );
    await user.click(load.getByRole("button", { name: "Load" }));

    expect(batchOf(store, otherAccount.address.pkh)?.operations).toEqual([tez(1), tez(2)]);
    expect(batchOf(store, account.address.pkh)).toBeUndefined();
    expect(mockToast).toHaveBeenCalledWith({
      description: `Added 2 operations from “Payroll” to ${otherAccount.label}.`,
      status: "success",
    });
  });

  it.each([
    [
      "a contract call",
      [
        tez(1),
        {
          type: "contract_call",
          contract: mockContractAddress(0),
          amount: "0",
          entrypoint: "mint",
          args: { int: "1" },
        },
      ] satisfies Operation[],
      account,
      "This template has a contract call or a contract origination, which a batch cannot hold yet. Save a template without them and load that one.",
    ],
    [
      "what a multisig cannot propose",
      [{ type: "stake", sender: account.address, amount: "1000000" }] satisfies Operation[],
      multisig,
      "A multisig account cannot propose some of the operations in this template. Load it into a regular account instead.",
    ],
  ])(
    "says why a template with %s cannot be loaded, and adds nothing",
    async (_, operations, into, why) => {
      const user = userEvent.setup();
      const queryClient = makeQueryClient();
      addTestAccount(store, multisig, queryClient);
      keep(store, template("t", "Saved", operations));
      render(<BatchPage />, { store, queryClient });

      await user.click(section().getByRole("button", { name: "Load template Saved" }));
      const load = await dialog("Load template Saved");
      await user.selectOptions(
        load.getByLabelText("Account"),
        `${into.label} (${formatPkh(into.address.pkh)})`
      );
      await user.click(load.getByRole("button", { name: "Load" }));

      expect(load.getByRole("alert")).toHaveTextContent(why);
      expect(load.getByLabelText("Account")).toHaveAccessibleDescription(why);
      expect(store.getState().batches[MAINNET.name]).toEqual([]);
      expect(mockToast).not.toHaveBeenCalled();
    }
  );

  it("renames a template where it is listed, and deletes one only once that is confirmed", async () => {
    const user = userEvent.setup();
    keep(store, template("payroll", "Payroll", [tez(1)]));
    keep(store, template("rent", "Rent", [tez(5)]));
    render(<BatchPage />, { store });

    await user.click(section().getByRole("button", { name: "Rename template Payroll" }));
    expect(section().getByLabelText("Name")).toHaveFocus();
    await user.keyboard("Rent{Enter}");
    expect(section().getByText("There is already a template named “Rent”.")).toBeVisible();
    await user.clear(section().getByLabelText("Name"));
    await user.type(section().getByLabelText("Name"), "Salaries{Enter}");
    expect(templates(store).map(saved => saved.name)).toEqual(["Salaries", "Rent"]);
    expect(section().getByRole("button", { name: "Rename template Salaries" })).toHaveFocus();

    await user.click(section().getByRole("button", { name: "Delete template Rent" }));
    const confirm = await dialog("Delete template");
    expect(confirm.getByText(batchCartTexts.deleteTemplateQuestion("Rent"))).toBeVisible();
    expect(templates(store)).toHaveLength(2);
    await user.click(confirm.getByRole("button", { name: "Delete template" }));

    expect(templates(store).map(saved => saved.name)).toEqual(["Salaries"]);
  });
});

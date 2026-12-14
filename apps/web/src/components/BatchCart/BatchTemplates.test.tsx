import { batchCartTexts } from "@maroni/components";
import {
  type FA12Transfer,
  type Operation,
  type TezTransfer,
  makeAccountOperations,
  mockMnemonicAccount,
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
import { MAINNET, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";

import { BatchCart } from "./BatchCart";
import { act, renderInDrawer, screen, userEvent, waitFor, within } from "../../testUtils";

const account = mockMnemonicAccount(0);
const otherAccount = mockMnemonicAccount(1);
const stranger = mockImplicitAddress(5);

const tez = (amount: number): TezTransfer => ({
  type: "tez",
  amount: String(amount * 1_000_000),
  recipient: stranger,
});

const contractCall: Operation = {
  type: "contract_call",
  contract: mockContractAddress(0),
  amount: "0",
  entrypoint: "mint",
  args: { int: "1" },
};

const queue = (store: MaroniStore, operations: Operation[], sender = account) =>
  store.dispatch(
    batchesActions.add({
      operations: makeAccountOperations(sender, sender, operations),
      network: MAINNET,
    })
  );

const template = (id: string, name: string, operations: Operation[]): BatchTemplate => ({
  id,
  name,
  createdAt: "2026-12-11T10:00:00.000Z",
  operations,
});

const keep = (store: MaroniStore, saved: BatchTemplate) =>
  store.dispatch(batchTemplatesActions.saveTemplate({ template: saved, network: MAINNET }));

const templates = (store: MaroniStore) => store.getState().batchTemplates[MAINNET.name] ?? [];
const batchOf = (store: MaroniStore, pkh = account.address.pkh) =>
  store.getState().batches[MAINNET.name]?.find(batch => batch.sender.address.pkh === pkh);

const button = (name: string) => screen.getByRole("button", { name });
const section = () => within(screen.getByRole("region", { name: "Templates" }));
const dialog = async (title: string) =>
  within(
    (await screen.findByRole("heading", { name: title })).closest<HTMLElement>('[role="dialog"]')!
  );

describe("<BatchCart /> templates", () => {
  let store: MaroniStore;

  beforeEach(() => {
    store = makeStore();
    addTestAccount(store, account);
    addTestAccount(store, otherAccount);
  });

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
    await renderInDrawer(<BatchCart />, store, queryClient);

    await user.click(section().getByRole("button", { name: "Load template Token" }));

    expect(batchOf(store)?.operations).toEqual([tez(1), transfer]);
    expect(mockToast).toHaveBeenCalledWith({
      description: `Added 2 operations from “Token” to ${account.label}.`,
      status: "success",
    });
  });

  it("says in one line that there are none yet", async () => {
    await renderInDrawer(<BatchCart />, store);

    expect(section().getByText(batchCartTexts.noTemplates("Mainnet"))).toBeVisible();
    expect(section().queryByRole("list")).not.toBeInTheDocument();
  });

  it("saves an account's batch under a name, and says where it is kept", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1), tez(2)]);
    await renderInDrawer(<BatchCart />, store);

    await user.click(button("Save as template"));

    const save = await dialog("Save as template");
    const name = save.getByLabelText("Name");
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription(
      "The template keeps these recipients and amounts, encrypted with your wallet in this browser."
    );
    await user.type(name, " Payroll {Enter}");

    expect(templates(store)).toEqual([
      {
        id: templates(store)[0]?.id,
        name: "Payroll",
        createdAt: templates(store)[0]?.createdAt,
        operations: [tez(1), tez(2)],
      },
    ]);
    expect(mockToast).toHaveBeenCalledWith({
      description: "Saved “Payroll” with 2 operations.",
      status: "success",
    });
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Save as template" })).not.toBeInTheDocument()
    );
    expect(section().getByText("Payroll")).toBeVisible();
    expect(section().getByText("2 operations")).toBeVisible();
    // The batch itself stays.
    expect(batchOf(store)?.operations).toHaveLength(2);
  });

  it("asks for a name no other template has", async () => {
    const user = userEvent.setup();
    keep(store, template("rent", "Rent", [tez(5)]));
    queue(store, [tez(1)]);
    await renderInDrawer(<BatchCart />, store);
    await user.click(button("Save as template"));
    const save = await dialog("Save as template");

    await user.click(save.getByRole("button", { name: "Save template" }));
    expect(save.getByText("A template needs a name.")).toBeVisible();
    expect(save.getByLabelText("Name")).toHaveFocus();

    await user.type(save.getByLabelText("Name"), "rent{Enter}");
    expect(save.getByText("There is already a template named “Rent”.")).toBeVisible();
    expect(templates(store)).toHaveLength(1);
  });

  it("says a batch with a contract call cannot become a template, and offers no form", async () => {
    const user = userEvent.setup();
    queue(store, [tez(1), contractCall]);
    await renderInDrawer(<BatchCart />, store);

    await user.click(button("Save as template"));

    const save = await dialog("Save as template");
    expect(save.getByText(batchCartTexts.TEMPLATE_CANNOT_HOLD)).toBeVisible();
    expect(save.queryByLabelText("Name")).not.toBeInTheDocument();
    expect(save.queryByRole("button", { name: "Save template" })).not.toBeInTheDocument();
  });

  it("loads a template into the selected account's batch, after what is queued", async () => {
    const user = userEvent.setup();
    keep(store, template("payroll", "Payroll", [tez(1), tez(2)]));
    queue(store, [tez(9)]);
    await renderInDrawer(<BatchCart />, store);

    expect(
      section().getByText(
        `Saved on Mainnet. Loading one adds its operations to the batch of ${account.label}.`
      )
    ).toBeVisible();
    await user.click(section().getByRole("button", { name: "Load template Payroll" }));

    expect(batchOf(store)?.operations).toEqual([tez(9), tez(1), tez(2)]);
    expect(mockToast).toHaveBeenCalledWith({
      description: `Added 2 operations from “Payroll” to ${account.label}.`,
      status: "success",
    });
  });

  it("shows why a template cannot be loaded, next to it, and adds nothing", async () => {
    const user = userEvent.setup();
    keep(store, template("calls", "Calls", [tez(1), contractCall]));
    await renderInDrawer(<BatchCart />, store);

    await user.click(section().getByRole("button", { name: "Load template Calls" }));

    const row = within(section().getByText("Calls").closest("li")!);
    expect(
      row.getByText(
        "This template has a contract call or a contract origination, which a batch cannot hold yet. Save a template without them and load that one."
      )
    ).toBeVisible();
    expect(batchOf(store)).toBeUndefined();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("renames a template where it is listed, with the keyboard", async () => {
    const user = userEvent.setup();
    keep(store, template("payroll", "Payroll", [tez(1)]));
    keep(store, template("rent", "Rent", [tez(5)]));
    await renderInDrawer(<BatchCart />, store);

    await user.click(section().getByRole("button", { name: "Rename template Payroll" }));
    const name = section().getByLabelText("Name");
    expect(name).toHaveFocus();
    expect(name).toHaveValue("Payroll");

    await user.keyboard("Rent{Enter}");
    expect(section().getByText("There is already a template named “Rent”.")).toBeVisible();

    await user.clear(name);
    await user.type(name, "Payroll, March{Enter}");
    expect(templates(store).map(saved => saved.name)).toEqual(["Payroll, March", "Rent"]);
    expect(section().getByRole("button", { name: "Rename template Payroll, March" })).toHaveFocus();

    // Escape leaves the name as it was.
    await user.keyboard("{Enter}");
    await user.keyboard("Something else{Escape}");
    expect(templates(store)[0]?.name).toBe("Payroll, March");
    expect(section().getByRole("button", { name: "Rename template Payroll, March" })).toHaveFocus();
  });

  it("deletes a template only once that is confirmed", async () => {
    const user = userEvent.setup();
    keep(store, template("payroll", "Payroll", [tez(1)]));
    keep(store, template("rent", "Rent", [tez(5)]));
    await renderInDrawer(<BatchCart />, store);

    await user.click(section().getByRole("button", { name: "Delete template Payroll" }));

    const confirm = await dialog("Delete template");
    expect(confirm.getByText(batchCartTexts.deleteTemplateQuestion("Payroll"))).toBeVisible();
    expect(templates(store)).toHaveLength(2);
    await user.click(confirm.getByRole("button", { name: "Delete template" }));

    expect(templates(store).map(saved => saved.name)).toEqual(["Rent"]);
    await waitFor(() =>
      expect(section().queryByRole("button", { name: "Load template Payroll" })).toBeNull()
    );

    act(() => {
      store.dispatch(batchTemplatesActions.deleteTemplate({ id: "rent", network: MAINNET }));
    });
    expect(section().getByText(batchCartTexts.noTemplates("Mainnet"))).toBeVisible();
  });
});

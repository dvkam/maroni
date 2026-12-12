import { batchCartTexts } from "@maroni/components";
import { type Operation, makeAccountOperations, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  batchesActions,
  makeStore,
  mockToast,
} from "@maroni/state";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";

import { BatchCart } from "./BatchCart";
import { renderInDrawer, screen, userEvent, waitFor, within } from "../../testUtils";

const account = mockMnemonicAccount(0);
const otherAccount = mockMnemonicAccount(1);
const alice = mockImplicitAddress(5);
const bob = mockImplicitAddress(6);

const csv = (text: string, name = "payroll.csv") => new File([text], name, { type: "text/csv" });
const spreadsheet = new File(["PK"], "payroll.xlsx", {
  type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
});

const queued = (store: MaroniStore) => store.getState().batches[MAINNET.name] ?? [];

const fileInput = () => screen.getByLabelText(batchCartTexts.IMPORT_CSV_LABEL);
const problem = () => screen.getByTestId("import-problem");

describe("<BatchCart /> importing a CSV file", () => {
  let store: MaroniStore;

  beforeEach(() => {
    store = makeStore();
    addTestAccount(store, account);
    addTestAccount(store, otherAccount);
  });

  it("states the format, and adds every transfer of a good file to the selected account's batch", async () => {
    const user = userEvent.setup();
    const existing: Operation = { type: "tez", recipient: bob, amount: "1" };
    store.dispatch(
      batchesActions.add({
        operations: makeAccountOperations(account, account, [existing]),
        network: MAINNET,
      })
    );
    await renderInDrawer(<BatchCart />, store);

    expect(fileInput()).toHaveAttribute("type", "file");
    expect(fileInput()).toHaveAccessibleDescription(
      `${batchCartTexts.CSV_FORMAT_HELP} Transfers are added to the batch of ${account.label}.`
    );

    await user.upload(fileInput(), csv(`recipient,amount\n${alice.pkh},1.5\n\n${bob.pkh}, 2\n`));

    await waitFor(() =>
      expect(queued(store)[0]?.operations).toEqual([
        existing,
        { type: "tez", recipient: alice, amount: "1500000" },
        { type: "tez", recipient: bob, amount: "2000000" },
      ])
    );
    expect(mockToast).toHaveBeenCalledWith({
      description: `Added 2 operations from payroll.csv to ${account.label}.`,
      status: "success",
    });
    expect(screen.queryByTestId("import-problem")).not.toBeInTheDocument();
  });

  it.each([
    ["a file that is not CSV", spreadsheet, batchCartTexts.CSV_NOT_CSV],
    ["an empty file", csv(""), batchCartTexts.CSV_EMPTY],
    ["a file of empty rows", csv("\n ,\n\n"), batchCartTexts.CSV_EMPTY],
    ["a file with only column names", csv("recipient,amount\n"), batchCartTexts.CSV_HEADER_ONLY],
    [
      "a file larger than a batch",
      csv(`${alice.pkh},1\n`.repeat(2000)),
      batchCartTexts.CSV_TOO_LARGE,
    ],
    [
      "more transfers than one operation holds",
      csv(`${alice.pkh},1\n`.repeat(201)),
      batchCartTexts.csvTooManyRows(201),
    ],
  ])("says what is wrong with %s and adds nothing", async (_, file, message) => {
    // A file of another type can still be chosen with "All files".
    const user = userEvent.setup({ applyAccept: false });
    await renderInDrawer(<BatchCart />, store);

    await user.upload(fileInput(), file);

    await waitFor(() => expect(problem()).toHaveTextContent(message));
    expect(screen.getByRole("alert")).toContainElement(problem());
    expect(queued(store)).toEqual([]);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("names each failing row by its number in the file, with the reason, and adds none of the file", async () => {
    const user = userEvent.setup();
    await renderInDrawer(<BatchCart />, store);

    await user.upload(
      fileInput(),
      csv(`to,amount\n${alice.pkh},1\n\n${bob.pkh},1.5.5\nnobody,2\n${alice.pkh},3`)
    );

    await waitFor(() =>
      expect(problem()).toHaveTextContent(
        "Nothing was added. Fix these 2 rows and import the file again."
      )
    );
    expect(
      within(problem())
        .getAllByRole("listitem")
        .map(item => item.textContent)
    ).toEqual(["Row 4: Invalid csv value: amount", "Row 5: Invalid csv value: recipient"]);
    expect(queued(store)).toEqual([]);

    // The fixed file, chosen again, goes in, and the message goes.
    await user.upload(fileInput(), csv(`${alice.pkh},1\n${bob.pkh},2`));
    await waitFor(() => expect(queued(store)[0]?.operations).toHaveLength(2));
    expect(screen.queryByTestId("import-problem")).not.toBeInTheDocument();
  });
});

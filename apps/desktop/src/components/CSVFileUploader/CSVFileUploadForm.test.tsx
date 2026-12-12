import { batchCartTexts } from "@maroni/components";
import { mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, addTestAccount, makeStore, mockToast } from "@maroni/state";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";

import { BatchPage } from "../../views/batch/BatchPage";
import { render, screen, userEvent, waitFor, within } from "../../mocks/testUtils";

const account = mockMnemonicAccount(0);
const alice = mockImplicitAddress(5);
const bob = mockImplicitAddress(6);

const csv = (text: string, name = "payroll.csv") => new File([text], name, { type: "text/csv" });
const spreadsheet = new File(["PK"], "payroll.xlsx", {
  type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
});

const queued = (store: MaroniStore) => store.getState().batches[MAINNET.name] ?? [];

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
});

const importButton = () => screen.getByRole("button", { name: batchCartTexts.IMPORT_CSV_LABEL });

// Opens the import from the rendered page and picks the sending account.
const openImport = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(importButton());
  const dialog = within(
    (
      await screen.findByRole("heading", { name: batchCartTexts.IMPORT_CSV_LABEL })
    ).closest<HTMLElement>('[role="dialog"]')!
  );
  await user.type(dialog.getByLabelText("From"), account.label);
  await user.tab();
  return dialog;
};

describe("<CSVFileUploadForm />", () => {
  it("states the format next to the button and the file, and adds every transfer of a good file", async () => {
    const user = userEvent.setup();
    render(<BatchPage />, { store });
    expect(importButton()).toHaveAccessibleDescription(batchCartTexts.CSV_FORMAT_HELP);

    const dialog = await openImport(user);
    expect(dialog.getByLabelText("CSV file")).toHaveAccessibleDescription(
      batchCartTexts.CSV_FORMAT_HELP
    );

    await user.upload(
      dialog.getByLabelText("CSV file"),
      csv(`recipient,amount\n${alice.pkh},1.5\n\n${bob.pkh},2`)
    );
    await user.click(dialog.getByRole("button", { name: "Import" }));

    await waitFor(() =>
      expect(queued(store)[0]?.operations).toEqual([
        { type: "tez", recipient: alice, amount: "1500000" },
        { type: "tez", recipient: bob, amount: "2000000" },
      ])
    );
    expect(mockToast).toHaveBeenCalledWith({
      description: `Added 2 operations from payroll.csv to ${account.label}.`,
      status: "success",
    });
  });

  it.each([
    ["a file that is not CSV", spreadsheet, batchCartTexts.CSV_NOT_CSV],
    ["an empty file", csv(""), batchCartTexts.CSV_EMPTY],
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
  ])("says what is wrong with %s, in the dialog, and adds nothing", async (_, file, message) => {
    const user = userEvent.setup({ applyAccept: false });
    render(<BatchPage />, { store });
    const dialog = await openImport(user);

    await user.upload(dialog.getByLabelText("CSV file"), file);
    await user.click(dialog.getByRole("button", { name: "Import" }));

    await waitFor(() => expect(dialog.getByTestId("import-problem")).toHaveTextContent(message));
    expect(queued(store)).toEqual([]);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("names each failing row by its number in the file, with the reason, and adds none of the file", async () => {
    const user = userEvent.setup();
    render(<BatchPage />, { store });
    const dialog = await openImport(user);

    await user.upload(
      dialog.getByLabelText("CSV file"),
      csv(`${alice.pkh},1\n${bob.pkh},abc\n${alice.pkh},2`)
    );
    await user.click(dialog.getByRole("button", { name: "Import" }));

    const problem = await dialog.findByTestId("import-problem");
    expect(problem).toHaveTextContent("Nothing was added. Fix this row and import the file again.");
    expect(
      within(problem)
        .getAllByRole("listitem")
        .map(item => item.textContent)
    ).toEqual(["Row 2: Invalid csv value: amount"]);
    expect(dialog.getByRole("alert")).toContainElement(problem);
    expect(queued(store)).toEqual([]);
  });
});

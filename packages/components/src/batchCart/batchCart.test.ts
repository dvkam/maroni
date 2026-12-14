import { type Operation, type Token } from "@maroni/core";
import { type BatchTemplate } from "@maroni/state";
import { mockContractAddress, mockImplicitAddress } from "@maroni/tezos";

import { csvFileProblem, importBatchCsvRows } from "./csvImport";
import { canBeSavedAsTemplate, templateNameProblem } from "./templates";
import * as texts from "./texts";
import {
  type EditableTransfer,
  amountProblem,
  amountRule,
  editedTransfer,
  recipientText,
  resolveRecipient,
  writtenAmount,
} from "./transferEdit";

const sender = mockImplicitAddress(0);
const alice = mockImplicitAddress(1);
const bob = mockImplicitAddress(2);
const contract = mockContractAddress(0);
const unknownContract = mockContractAddress(3);

const usdt: Token = {
  type: "fa2",
  contract: contract.pkh,
  tokenId: "0",
  metadata: { decimals: "6", symbol: "USDt" },
};
const nft: Token = {
  id: 1,
  type: "nft",
  contract: contract.pkh,
  tokenId: "9",
  metadata: {},
  displayUri: "",
  totalSupply: "10",
};
const getToken = (pkh: string, tokenId: string) =>
  [usdt, nft].find(token => token.contract === pkh && token.tokenId === tokenId);

const tez = (amount: string): EditableTransfer => ({ type: "tez", recipient: alice, amount });
const fa2 = (tokenId: string, amount: string): EditableTransfer => ({
  type: "fa2",
  sender,
  recipient: alice,
  contract,
  tokenId,
  amount,
});

describe("the words both apps use", () => {
  // The web cart and the desktop batch page take these from here; this table pins them.
  it.each([
    [
      texts.CSV_FORMAT_HELP,
      "One transfer per row: recipient, amount for tez, or recipient, amount, token contract, token ID for a token (leave out the ID for 0). Write amounts as in the send form, like 1.5. A first row of column names is skipped.",
    ],
    [texts.ADD_TO_BATCH, "Add to batch"],
    [texts.IMPORT_CSV_LABEL, "Import CSV file"],
    [texts.CSV_NOT_CSV, "This is not a CSV file. Choose a file whose name ends in .csv."],
    [texts.CSV_EMPTY, "This file is empty. Add a row for each transfer."],
    [
      texts.CSV_HEADER_ONLY,
      "This file has only a row of column names. Add a row for each transfer.",
    ],
    [
      texts.CSV_TOO_LARGE,
      "This file is over 64 KB, more than a batch can hold. A file can have at most 200 transfers.",
    ],
    [
      texts.csvTooManyRows(201),
      "This file has 201 transfers. Import at most 200 at a time, so that the batch fits in one operation.",
    ],
    [texts.csvRowsFailed(1), "Nothing was added. Fix this row and import the file again."],
    [texts.csvRowsFailed(3), "Nothing was added. Fix these 3 rows and import the file again."],
    [texts.csvMoreRows(1), "And 1 more row with an error."],
    [
      texts.csvImported(2, "payroll.csv", "Main account"),
      "Added 2 operations from payroll.csv to Main account.",
    ],
    [texts.editOperationLabel(2), "Edit operation 2"],
    [
      texts.noTemplates("Mainnet"),
      "No templates on Mainnet yet. Save a batch as a template to queue it again later.",
    ],
    [
      texts.templatesIntro("Mainnet", "Main account"),
      "Saved on Mainnet. Loading one adds its operations to the batch of Main account.",
    ],
    [
      texts.templatesIntro("Mainnet", undefined),
      "Saved on Mainnet. Loading one adds its operations to the batch of the account you choose.",
    ],
    [
      texts.deleteTemplateQuestion("Payroll"),
      "Delete the template “Payroll”? Batches it was loaded into keep their operations. This cannot be undone.",
    ],
    [texts.templateSaved("Payroll", 1), "Saved “Payroll” with 1 operation."],
    [
      texts.templateLoaded("Payroll", 2, "Savings"),
      "Added 2 operations from “Payroll” to Savings.",
    ],
  ])("%s", (text, expected) => {
    expect(text).toBe(expected);
  });
});

describe("editing a transfer", () => {
  it("writes and reads tez amounts in tez", () => {
    const rule = amountRule(tez("1500000"), undefined);

    expect(rule).toEqual({ label: "Amount", unit: "XTZ", decimals: 6 });
    expect(writtenAmount(tez("1500000"), rule)).toBe("1.5");
    expect(writtenAmount(tez("5"), rule)).toBe("0.000005");
    expect(writtenAmount(tez("12000000"), rule)).toBe("12");
    expect(editedTransfer(tez("1"), { recipient: bob.pkh, amount: " 2.25 " }, rule)).toEqual({
      type: "tez",
      recipient: bob,
      amount: "2250000",
    });
  });

  it("keeps every digit of a large token amount", () => {
    const transfer = fa2("0", "123456789012345678901234567890");
    const rule = amountRule(transfer, usdt);

    expect(rule).toEqual({ label: "Amount", unit: "USDt", decimals: 6 });
    expect(writtenAmount(transfer, rule)).toBe("123456789012345678901234.56789");
    expect(editedTransfer(transfer, { recipient: alice.pkh, amount: "0.000001" }, rule)).toEqual({
      ...transfer,
      amount: "1",
    });
  });

  it("counts an NFT in whole pieces, and a token it knows nothing about in its smallest units", () => {
    expect(amountRule(fa2("9", "2"), nft)).toEqual({ label: "Quantity", unit: "", decimals: 0 });
    expect(amountRule(fa2("3", "2"), undefined)).toEqual({
      label: "Amount",
      unit: "",
      decimals: 0,
    });
    expect(
      amountRule(fa2("3", "2"), { ...usdt, metadata: { decimals: "1000", symbol: "BIG" } })
    ).toEqual({ label: "Amount", unit: "", decimals: 0 });
  });

  it.each([
    ["", 6, "Amount is required"],
    ["  ", 6, "Amount is required"],
    ["abc", 6, "Enter a number, like 1.5"],
    ["1e3", 6, "Enter a number, like 1.5"],
    ["-1", 6, "Enter a number, like 1.5"],
    ["1,5", 6, "Enter a number, like 1.5"],
    ["1.1234567", 6, "Please enter a value with up to 6 decimal places"],
    ["0", 6, "Enter an amount above 0"],
    ["0.000000", 6, "Enter an amount above 0"],
    ["1.5", 0, "Enter a whole number"],
    ["1.123456", 6, undefined],
    [" 3 ", 0, undefined],
  ])("says %j with %i decimals is %j", (value, decimals, problem) => {
    expect(amountProblem(value, { label: "Amount", unit: "", decimals })).toBe(problem);
  });

  it("asks for at least one whole NFT", () => {
    const quantity = { label: "Quantity", unit: "", decimals: 0 } as const;

    expect(amountProblem("", quantity)).toBe("Quantity is required");
    expect(amountProblem("0", quantity)).toBe("Min quantity is 1");
    expect(amountProblem("1.5", quantity)).toBe("Enter a whole number");
    expect(amountProblem("2", quantity)).toBeUndefined();
  });

  it("finds the recipient by name or address, as the send form does", () => {
    const known = [{ name: "Alice", pkh: alice.pkh }];

    expect(recipientText(alice.pkh, known)).toBe("Alice");
    expect(recipientText(bob.pkh, known)).toBe(bob.pkh);
    expect(resolveRecipient("Alice", known)).toBe(alice.pkh);
    expect(resolveRecipient(` ${bob.pkh} `, known)).toBe(bob.pkh);
    expect(resolveRecipient(contract.pkh, known)).toBe(contract.pkh);
    expect(resolveRecipient("Alic", known)).toBeUndefined();
    expect(resolveRecipient("", known)).toBeUndefined();
  });
});

describe("importing a CSV file", () => {
  const context = { sender, getToken };
  const read = (rows: string[][]) => importBatchCsvRows(rows, [], context);

  it("refuses files that are not CSV, empty or too large before reading them", () => {
    expect(csvFileProblem({ name: "payroll.xlsx", type: "", size: 10 })).toMatchObject({
      problem: texts.CSV_NOT_CSV,
    });
    expect(csvFileProblem({ name: "PAYROLL.CSV", type: "", size: 10 })).toBeUndefined();
    expect(csvFileProblem({ name: "export", type: "text/csv", size: 10 })).toBeUndefined();
    expect(csvFileProblem({ name: "a.csv", type: "text/csv", size: 0 })).toMatchObject({
      problem: texts.CSV_EMPTY,
    });
    expect(csvFileProblem({ name: "a.csv", type: "text/csv", size: 64 * 1024 })).toBeUndefined();
    expect(csvFileProblem({ name: "a.csv", type: "text/csv", size: 64 * 1024 + 1 })).toMatchObject({
      problem: texts.CSV_TOO_LARGE,
    });
  });

  it("reads tez and token transfers, and skips a row of column names and empty rows", () => {
    const outcome = read([
      ["recipient", "amount", "contract", "token id"],
      [alice.pkh, "1.5"],
      [""],
      [bob.pkh, "2", contract.pkh, "0"],
    ]);

    expect(outcome).toEqual({
      ok: true,
      operations: [
        { type: "tez", recipient: alice, amount: "1500000" },
        { type: "fa2", sender, recipient: bob, contract, tokenId: "0", amount: "2000000" },
      ],
    });
  });

  it("says a file with no rows, or only column names, is empty", () => {
    expect(read([[""], [" ", ""]])).toMatchObject({ ok: false, problem: texts.CSV_EMPTY });
    expect(read([["to", "amount"], [""]])).toMatchObject({
      ok: false,
      problem: texts.CSV_HEADER_ONLY,
      rows: [],
    });
  });

  it("refuses more transfers than one operation holds", () => {
    const rows = Array.from({ length: 201 }, () => [alice.pkh, "1"]);

    expect(read(rows)).toMatchObject({ ok: false, problem: texts.csvTooManyRows(201) });
    expect(read(rows.slice(1))).toMatchObject({ ok: true });
  });

  it("names each failing row by its number in the file, with the reason, and adds nothing", () => {
    const outcome = importBatchCsvRows(
      [
        ["to", "amount"],
        [alice.pkh, "1"],
        [""],
        [alice.pkh, "abc"],
        [bob.pkh, "1", unknownContract.pkh],
        [alice.pkh, '"2'],
      ],
      [{ row: 5, message: "Quoted field unterminated" }, { message: "Unable to auto-detect" }],
      context
    );

    expect(outcome).toEqual({
      ok: false,
      problem: "Nothing was added. Fix these 3 rows and import the file again.",
      rows: [
        { rowNumber: 4, error: "Invalid csv value: amount" },
        { rowNumber: 5, error: `Unknown token ${unknownContract.pkh} 0` },
        { rowNumber: 6, error: "Quoted field unterminated" },
      ],
      moreRows: 0,
    });
  });

  it("adds nothing when one token row has no declared precision", () => {
    const outcome = importBatchCsvRows(
      [
        [alice.pkh, "1"],
        [bob.pkh, "12", contract.pkh, "0"],
      ],
      [],
      { sender, getToken: () => ({ ...usdt, metadata: {} }) }
    );

    expect(outcome).toEqual({
      ok: false,
      problem: texts.csvRowsFailed(1),
      rows: [
        {
          rowNumber: 2,
          error: `Token ${contract.pkh} 0 does not declare a usable number of decimals, so its amount cannot be converted and this row has to be removed`,
        },
      ],
      moreRows: 0,
    });
  });

  it("lists the first ten failing rows and counts the rest", () => {
    const outcome = read(Array.from({ length: 12 }, () => [alice.pkh, "x"]));

    expect(outcome).toMatchObject({ ok: false, moreRows: 2 });
    expect(outcome.ok ? [] : outcome.rows.map(({ rowNumber }) => rowNumber)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });
});

const template = (id: string, name: string): BatchTemplate => ({
  id,
  name,
  createdAt: "2026-12-11T10:00:00.000Z",
  operations: [tez("1")],
});

describe("templates", () => {
  const saved = [template("a", "Payroll"), template("b", "Rent")];

  it("needs a name that no other template on the network has", () => {
    expect(templateNameProblem("  ", saved)).toBe("A template needs a name.");
    expect(templateNameProblem(" payroll ", saved)).toBe(
      "There is already a template named “Payroll”."
    );
    expect(templateNameProblem("PAYROLL", saved, "a")).toBeUndefined();
    expect(templateNameProblem("Payroll, March", saved)).toBeUndefined();
  });

  it("says a batch with a contract call or an origination cannot become one", () => {
    const call: Operation = {
      type: "contract_call",
      contract,
      amount: "0",
      entrypoint: "mint",
      args: { int: "1" },
    };

    expect(canBeSavedAsTemplate([tez("1"), fa2("0", "1")])).toBe(true);
    expect(canBeSavedAsTemplate([tez("1"), call])).toBe(false);
  });
});

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { type Page } from "@playwright/test";

import { SCREENS_DIR } from "./apps";
import { type Shot, captureName, settle } from "./capture";
import { pdfPageTexts } from "./pdfText";
import { expect } from "./test";
import { MAINNET_TZKT_HOST } from "../src/mainnet";
import { type Responder, json } from "../src/network";
import { FIRST_ACCOUNT } from "../src/wallet";

export const DIALOG = "activity-export/dialog";
export const PRINTING = "activity-export/printing";

/** The column headings of the report's table, as they are printed. */
export const REPORT_COLUMNS = [
  "Date and time",
  "What happened (operation)",
  "Counterparty",
  "Amount",
  "Asset",
  "Fee (XTZ)",
] as const;

/** Chooses the printable report in the export dialog and waits for its description. */
export const choosePrintableReport = async (page: Page) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Format", { exact: true }).selectOption("pdf_print");
  await expect(dialog.getByLabel("Format", { exact: true })).toHaveAccessibleDescription(
    "A statement to read, print or save as a PDF, with totals. Up to 5,000 rows."
  );
};

const TZKT_LEVEL = { "Tzkt-Level": "11000000" };

// Two transactions of the fixture wallet's first account this year, as TzKT lists them.
const transaction = (id: number, fields: Record<string, unknown>) => ({
  type: "transaction",
  id,
  level: 10_900_000 + id,
  timestamp: "2026-06-01T10:00:00Z",
  hash: `oo${String(id).padStart(3, "0")}7hRvsQyXbHqmUbTDrLmn1cDXtZ9g2KwXo4NNeBEqVHcuZuAb`,
  counter: 1000 + id,
  sender: { address: "tz1Te4MXuNYxyyuPqmAQdnKwkD8ZgSF9M7d6" },
  target: { address: FIRST_ACCOUNT },
  amount: 1_250_500_000,
  status: "applied",
  bakerFee: 0,
  storageFee: 0,
  allocationFee: 0,
  ...fields,
});

const HISTORY = [
  transaction(2, {
    timestamp: "2026-09-14T16:20:00Z",
    sender: { address: FIRST_ACCOUNT },
    target: { address: "tz1Te4MXuNYxyyuPqmAQdnKwkD8ZgSF9M7d6" },
    amount: 12_345_678,
    bakerFee: 842,
  }),
  transaction(1, {}),
];

/**
 * TzKT answering an export of the first account: its latest block, two transactions, and no
 * other operations or token transfers. Queries of an export carry a time window or ask for the
 * token transfers of given operations, which tells them from the app's other requests.
 */
export const tzktHistory: Responder = url => {
  const query = url.searchParams;
  if (url.pathname === "/v1/head") {
    return json("tzkt: latest block", { level: 11_000_000, timestamp: "2026-12-11T09:59:00Z" });
  }
  const isExport = query.has("timestamp.le") || query.has("transactionId.in");
  if (!isExport) {
    return undefined;
  }
  if (url.pathname === "/v1/operations/transactions" && !query.has("offset.cr")) {
    return json("tzkt: two transactions of the first account", HISTORY, TZKT_LEVEL);
  }
  if (url.pathname.startsWith("/v1/operations/") || url.pathname === "/v1/tokens/transfers") {
    return json(`tzkt: no more ${url.pathname.slice("/v1/".length)}`, [], TZKT_LEVEL);
  }
  return undefined;
};

export { MAINNET_TZKT_HOST };

/** Where a capture of this shot is saved, with this extension. */
export const capturePath = (shot: Shot, extension: string) =>
  join(SCREENS_DIR, `${captureName(shot)}.${extension}`);

const save = async (path: string, data: Buffer | string) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
};

/**
 * Checks, with the page in print media, that the report is all that prints: the app and its
 * dialog are hidden, the report shows, its table header repeats on every page and no row breaks
 * across pages, as far as the browser's styles say so.
 */
export const expectReportAloneInPrint = async (page: Page) => {
  await page.emulateMedia({ media: "print" });
  const report = page.getByTestId("activity-report");
  await expect(report).toBeVisible();
  await expect(page.locator("#root")).toBeHidden();
  await expect(page.getByRole("dialog")).toBeHidden();
  const layout = await page.evaluate(() => {
    const [header, row, sheet] = [
      "[data-testid='activity-report-rows'] thead",
      "[data-testid='activity-report-rows'] tbody tr",
      "[data-testid='activity-report']",
    ].map(selector => {
      const element = document.querySelector(selector);
      return element === null ? null : getComputedStyle(element);
    });
    return {
      header: header?.display ?? null,
      row: row?.breakInside ?? null,
      background: sheet?.backgroundColor ?? null,
      color: sheet?.color ?? null,
      // Every element of the report draws on white or on nothing.
      backgrounds: [
        ...new Set(
          [...document.querySelectorAll("[data-testid='activity-report'] *")].map(
            element => getComputedStyle(element).backgroundColor
          )
        ),
      ],
    };
  });
  return layout;
};

/**
 * Saves the page as it prints: as a PDF (`<capture>.pdf`) and, in print media, as one image of
 * the whole report (`<capture>.png`), both under the state's name with `-printed` added, apart
 * from the screenshot of the same state on screen. Returns the text of each page of the PDF.
 */
export const savePrinted = async (
  page: Page,
  shot: Shot,
  options: Parameters<Page["pdf"]>[0] = {}
) => {
  const printed = { ...shot, state: `${shot.state}-printed` };
  await page.emulateMedia({ media: "print" });
  await settle(page);
  const pdf = await page.pdf({ format: "A4", printBackground: false, ...options });
  await save(capturePath(printed, "pdf"), pdf);
  await page.screenshot({ path: capturePath(printed, "png"), fullPage: true, caret: "hide" });
  return { pdf, pages: pdfPageTexts(pdf) };
};

/** Saves a PDF the page handed over, as the desktop app's main process would write it. */
export const savePdf = async (shot: Shot, pdf: Buffer) => {
  await save(capturePath(shot, "pdf"), pdf);
  return pdfPageTexts(pdf);
};

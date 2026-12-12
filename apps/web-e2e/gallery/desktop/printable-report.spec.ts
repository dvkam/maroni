import { openState, screenshot } from "../capture";
import { squeezed } from "../pdfText";
import {
  DIALOG,
  MAINNET_TZKT_HOST,
  PRINTING,
  REPORT_COLUMNS,
  choosePrintableReport,
  expectReportAloneInPrint,
  savePdf,
  savePrinted,
  tzktHistory,
} from "../printedReport";
import { expect, test } from "../test";

declare global {
  interface Window {
    /** The desktop app's bridge to its main process, as far as the export uses it. */
    electronAPI?: { saveReportAsPdf: (name: string) => Promise<unknown> };
    /** What the test answers in place of the main process. */
    saveReportAsPdfInTest?: (name: string) => Promise<unknown>;
  }
}

// The desktop app prints with Electron's printToPDF (public/reportPdf.js): no backgrounds, page
// numbers in a footer. Chromium's own printing to PDF, which the headless browser does, takes
// the same options.
const DESKTOP_PDF = {
  format: "A4",
  printBackground: false,
  displayHeaderFooter: true,
  headerTemplate: "<span></span>",
  footerTemplate:
    '<div style="width: 100%; margin: 0 14mm; font: 8px system-ui, sans-serif; color: #000; ' +
    'text-align: right;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
} as const;

test("the export dialog offers a printable report", async ({ page, galleryApp, gallerySize }) => {
  const shot = {
    entry: DIALOG,
    state: "one-account",
    theme: "desktop",
    size: gallerySize,
  } as const;
  await openState(page, galleryApp, shot, ["Export activity", "Main account"]);

  await choosePrintableReport(page);

  await screenshot(page, { ...shot, state: "printable-report" });
});

test("exporting a printable report saves the window, showing the report alone, as a PDF", async ({
  page,
  network,
  galleryApp,
  gallerySize,
}) => {
  network.answer(MAINNET_TZKT_HOST, tzktHistory);
  const shot = {
    entry: DIALOG,
    state: "one-account",
    theme: "desktop",
    size: gallerySize,
  } as const;
  // In place of Electron's main process: while the page waits for its answer, print the page as
  // it is, the way the main process prints the window that asked.
  const suggested: string[] = [];
  let pdf: Buffer | undefined;
  await page.exposeFunction("saveReportAsPdfInTest", async (name: string) => {
    suggested.push(name);
    pdf = await page.pdf(DESKTOP_PDF);
    return { status: "saved", filename: "Activity statement 2026.pdf" };
  });
  await page.addInitScript(() => {
    window.electronAPI = {
      saveReportAsPdf: async name => window.saveReportAsPdfInTest?.(name),
    };
  });
  await openState(page, galleryApp, shot, ["Export activity", "Main account"]);

  await choosePrintableReport(page);
  await page.getByRole("dialog").getByRole("button", { name: "Export", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("export-filename")).toHaveText("Activity statement 2026.pdf");
  expect(suggested).toHaveLength(1);
  expect(suggested[0]).toMatch(
    /^maroni-activity-tz1\w+-mainnet-2026-01-01-to-2026-12-11-report\.pdf$/
  );
  if (pdf === undefined) {
    throw new Error("The page never asked to save a PDF");
  }
  const pages = await savePdf({ ...shot, state: "saved-pdf" }, pdf);
  const text = squeezed(pages.join(""));
  // The report, and none of the dialog that was on screen.
  expect(text).toContain(squeezed("Activity of Main account on mainnet"));
  for (const column of REPORT_COLUMNS) {
    expect(text).toContain(squeezed(column));
  }
  expect(text).toContain(squeezed("Not included in this report"));
  pages.forEach((pageText, index) => {
    expect(squeezed(pageText)).toContain(squeezed(`Page ${index + 1} of ${pages.length}`));
  });
  expect(text).not.toContain(squeezed("Saving the report as a PDF"));
  expect(text).not.toContain(squeezed("Time frame"));

  await expect(page.locator("#maroni-print-root")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Done", exact: true })).toBeFocused();
  await screenshot(page, { ...shot, state: "saved-pdf" });
});

for (const state of ["statement", "long-statement", "no-activity"] as const) {
  test(`the report as the desktop app saves it: ${state}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot = { entry: PRINTING, state, theme: "desktop", size: gallerySize } as const;
    await openState(page, galleryApp, shot, ["Export activity"]);
    await expectReportAloneInPrint(page);

    const { pages } = await savePrinted(page, shot, DESKTOP_PDF);

    expect(squeezed(pages.join(""))).toContain(squeezed("Activity of Main account on mainnet"));
    expect(squeezed(pages.at(-1) ?? "")).toContain(
      squeezed(`Page ${pages.length} of ${pages.length}`)
    );
  });
}

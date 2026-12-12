import { openState, screenshot } from "../capture";
import { squeezed } from "../pdfText";
import {
  DIALOG,
  MAINNET_TZKT_HOST,
  PRINTING,
  REPORT_COLUMNS,
  choosePrintableReport,
  expectReportAloneInPrint,
  savePrinted,
  tzktHistory,
} from "../printedReport";
import { expect, test } from "../test";

declare global {
  interface Window {
    /** What the page held each time it asked the browser to print (see the init script below). */
    printed?: {
      title: string;
      printing: boolean;
      heading: string | null;
      appShown: boolean;
      reportShown: boolean;
    }[];
  }
}

for (const theme of ["light", "dark"] as const) {
  test(`the export dialog offers a printable report, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot = { entry: DIALOG, state: "one-account", theme, size: gallerySize } as const;
    await openState(page, galleryApp, shot, ["Export activity", "Main account"]);

    await choosePrintableReport(page);

    await screenshot(page, { ...shot, state: "printable-report" });
  });
}

test("exporting a printable report prints the report alone, once, and leaves the dialog as it was", async ({
  page,
  network,
  galleryApp,
  gallerySize,
}) => {
  network.answer(MAINNET_TZKT_HOST, tzktHistory);
  // The headless browser has no print dialog. In its place, the page notes what it held and what
  // a printer would get: the page is in print media for the whole test.
  await page.addInitScript(() => {
    window.printed = [];
    window.print = () => {
      const view = document.getElementById("maroni-print-root");
      const app = document.getElementById("root");
      window.printed?.push({
        title: document.title,
        printing: document.documentElement.classList.contains("maroni-printing"),
        heading: view?.querySelector("h1")?.textContent ?? null,
        appShown: app !== null && getComputedStyle(app).display !== "none",
        reportShown: view !== null && getComputedStyle(view).display !== "none",
      });
    };
  });
  await page.emulateMedia({ media: "print" });
  const shot = { entry: DIALOG, state: "one-account", theme: "light", size: gallerySize } as const;
  await openState(page, galleryApp, shot, ["Export activity", "Main account"]);
  const title = await page.title();

  await choosePrintableReport(page);
  await page.getByRole("dialog").getByRole("button", { name: "Export", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("export-printed")).toHaveText(
    /The report went to your browser’s print dialog\./
  );
  const printed = (await page.evaluate(() => window.printed)) ?? [];
  expect(printed).toHaveLength(1);
  const [{ title: printedTitle, ...atPrint } = { title: "" }] = printed;
  expect(printedTitle).toMatch(/^maroni-activity-tz1\w+-mainnet-2026-01-01-to-2026-12-11-report$/);
  expect(atPrint).toEqual({
    printing: true,
    heading: "Activity of Main account on mainnet",
    appShown: false,
    reportShown: true,
  });
  // Back as it was: no report, no print styles, the page's own title, focus in the dialog.
  await expect(page.locator("#maroni-print-root")).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveClass(/maroni-printing/);
  expect(await page.title()).toBe(title);
  await expect(dialog.getByRole("button", { name: "Done", exact: true })).toBeFocused();
  await expect(dialog.getByTestId("export-summary")).toContainText("2 rows");
  await expect(page.getByTestId("export-announcer")).toHaveText(
    "Report of 2 rows sent to the print dialog. Print it there or save it as a PDF."
  );

  await page.emulateMedia({ media: "screen" });
  await screenshot(page, { ...shot, state: "printed" });
});

test.describe("the printed report", () => {
  // Paper has one size; the phone project would print the same pages.
  test.skip(({ gallerySize }) => gallerySize.isPhone, "printed once, from the wide window");

  test("is the report alone, black on white, with its header on every page and no row split", async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot = {
      entry: PRINTING,
      state: "long-statement",
      theme: "light",
      size: gallerySize,
    } as const;
    await openState(page, galleryApp, shot, ["Export activity"]);

    const layout = await expectReportAloneInPrint(page);
    expect(layout).toMatchObject({
      header: "table-header-group",
      row: "avoid",
      background: "rgb(255, 255, 255)",
      color: "rgb(0, 0, 0)",
    });
    // Inside the white sheet, nothing has a background of its own.
    expect(layout.backgrounds).toEqual(["rgba(0, 0, 0, 0)"]);

    const hashes = await page
      .getByTestId("activity-report-rows")
      .locator("tbody tr td:nth-child(2) bdi")
      .allTextContents();
    expect(hashes).toHaveLength(180);
    const { pages } = await savePrinted(page, shot);
    const tablePages = pages.filter(text => hashes.some(hash => text.includes(hash.slice(0, 8))));
    expect(tablePages.length).toBeGreaterThan(2);
    // The column headings start every page the table runs over.
    for (const text of tablePages) {
      for (const column of REPORT_COLUMNS) {
        expect(squeezed(text)).toContain(squeezed(column));
      }
    }
    // Each row is whole on one page: its hash, which wraps over lines, is never cut in two.
    for (const hash of hashes) {
      expect(pages.filter(text => squeezed(text).includes(hash))).toHaveLength(1);
    }
  });

  for (const state of ["statement", "no-activity"] as const) {
    test(`is saved as a PDF and as an image: ${state}`, async ({
      page,
      galleryApp,
      gallerySize,
    }) => {
      const shot = { entry: PRINTING, state, theme: "light", size: gallerySize } as const;
      await openState(page, galleryApp, shot, ["Export activity"]);
      await expectReportAloneInPrint(page);

      const { pages } = await savePrinted(page, shot);

      const text = squeezed(pages.join("\n"));
      expect(text).toContain(squeezed("Activity of Main account on mainnet"));
      expect(text).toContain(squeezed("Not included in this report"));
      if (state === "no-activity") {
        expect(text).toContain(squeezed("There was no activity on this account in this period."));
      } else {
        // Values from outside the app print as the text they are.
        expect(text).toContain(squeezed(`<img src=x onerror="alert(1)">`));
        // A PDF holds right-to-left text as shaped letters in the order they are drawn.
        const letters = new Intl.Segmenter("ar").segment(squeezed("دينار رقمي"));
        const drawn = Array.from(letters, ({ segment }) => segment)
          .toReversed()
          .join("");
        expect(text.normalize("NFKC")).toContain(drawn);
      }
    });
  }
});

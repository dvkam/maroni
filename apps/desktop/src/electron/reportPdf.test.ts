import { createRequire } from "node:module";

import type * as ReportPdfModule from "../../public/reportPdf.js";

// reportPdf.js is a CommonJS file shipped next to electron.js, so it is loaded through Node's own
// require, exactly as the Electron main process does.
const { paperSizeFor, reportPdfFileName, reportPdfOptions } = createRequire(import.meta.url)(
  "../../public/reportPdf.js"
) as typeof ReportPdfModule;

describe("reportPdfFileName", () => {
  it("keeps a name the app suggests, as a PDF", () => {
    expect(
      reportPdfFileName("maroni-activity-tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h-mainnet-report.pdf")
    ).toBe("maroni-activity-tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h-mainnet-report.pdf");
    expect(reportPdfFileName("statement")).toBe("statement.pdf");
    expect(reportPdfFileName("Statement.PDF")).toBe("Statement.pdf");
  });

  it.each([
    // Only the last segment of a path is kept: the person picks the folder.
    ["/etc/cron.d/job", "job.pdf"],
    ["..\\..\\Startup\\run.bat", "run.bat.pdf"],
    // Characters no file system takes, and direction marks that fake an extension.
    ['a<b>c:d"e|f?g*h', "abcdefgh.pdf"],
    ["invoice‮fdp.exe", "invoicefdp.exe.pdf"],
    ["line\nbreak\u0000", "linebreak.pdf"],
    // Hidden files, and names that end in dots or spaces, which Windows strips.
    [".bashrc", "bashrc.pdf"],
    ["report. . .", "report.pdf"],
    // Device names Windows reserves.
    ["NUL", "maroni-activity-report.pdf"],
    ["com1.txt", "maroni-activity-report.pdf"],
    // Nothing left to use.
    ["", "maroni-activity-report.pdf"],
    ["/", "maroni-activity-report.pdf"],
    [42, "maroni-activity-report.pdf"],
    [null, "maroni-activity-report.pdf"],
  ])("makes %j into %j", (suggested, name) => {
    expect(reportPdfFileName(suggested)).toBe(name);
  });

  it("shortens a long name and keeps its extension", () => {
    const name = reportPdfFileName(`${"a".repeat(300)}.pdf`);

    expect(name).toBe(`${"a".repeat(120)}.pdf`);
  });
});

describe("reportPdfOptions", () => {
  it("prints without backgrounds, on the country's paper, with page numbers only", () => {
    const options = reportPdfOptions("DE");

    expect(options).toMatchObject({
      pageSize: "A4",
      printBackground: false,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
    });
    expect(options.footerTemplate).toContain(
      'Page <span class="pageNumber"></span> of <span class="totalPages"></span>'
    );
    expect(reportPdfOptions("US").pageSize).toBe("Letter");
  });
});

describe("paperSizeFor", () => {
  it("prints on Letter in North America and on A4 elsewhere", () => {
    expect(paperSizeFor("US")).toBe("Letter");
    expect(paperSizeFor("ca")).toBe("Letter");
    expect(paperSizeFor("DE")).toBe("A4");
    expect(paperSizeFor("")).toBe("A4");
    expect(paperSizeFor(undefined)).toBe("A4");
  });
});

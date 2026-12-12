// What the main process decides for a report the renderer asks it to save as a PDF.
//
// Kept free of Electron imports so it can be unit-tested in plain Node
// (src/electron/reportPdf.test.ts).

const FALLBACK_NAME = "maroni-activity-report.pdf";
// Most file systems allow 255 bytes per name; this leaves room for a copy number a system adds.
const MAX_NAME_LENGTH = 120;
// Characters no file name may contain on Windows, macOS or Linux, control characters, and the
// direction marks that can make a name show an extension it does not have.
const UNSAFE_CHARACTERS = /[<>:"|?*\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g;
// Names Windows reserves for devices, with or without an extension.
const RESERVED_NAMES = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/**
 * The file name the save dialog suggests for a name the renderer proposed: its last path
 * segment, with characters no file system takes and leading dots removed, shortened, and ending
 * in `.pdf`. The renderer never chooses where the file goes; the person does, in the dialog.
 *
 * @param {unknown} suggested
 * @returns {string}
 */
const reportPdfFileName = suggested => {
  if (typeof suggested !== "string") {
    return FALLBACK_NAME;
  }
  const lastSegment = suggested.split(/[\\/]/).pop() ?? "";
  let name = lastSegment
    .replace(UNSAFE_CHARACTERS, "")
    .trim()
    .replace(/^\.+/, "")
    .replace(/\.pdf$/i, "")
    .replace(/[. ]+$/, "");
  if (name === "" || RESERVED_NAMES.test(name)) {
    return FALLBACK_NAME;
  }
  if (name.length > MAX_NAME_LENGTH) {
    name = name.slice(0, MAX_NAME_LENGTH).replace(/[. ]+$/, "");
  }
  return `${name}.pdf`;
};

// Countries where Letter, not A4, is the usual paper size.
const LETTER_COUNTRIES = new Set(["US", "CA", "MX", "PR", "PH", "CL", "CO", "VE", "GT", "CR"]);

/**
 * The paper size to print on, from the country of the system's locale (`app.getLocaleCountryCode`).
 *
 * @param {unknown} countryCode
 * @returns {"A4" | "Letter"}
 */
const paperSizeFor = countryCode =>
  typeof countryCode === "string" && LETTER_COUNTRIES.has(countryCode.toUpperCase())
    ? "Letter"
    : "A4";

// Chromium fills the elements with these classes; nothing else goes into the templates.
const FOOTER =
  '<div style="width: 100%; margin: 0 14mm; font: 8px system-ui, sans-serif; color: #000; ' +
  'text-align: right;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>';

/**
 * How to print the report to a PDF (`webContents.printToPDF`): on the country's paper, without
 * backgrounds, with page numbers in the bottom margin and nothing in the top one.
 *
 * @param {unknown} countryCode
 */
const reportPdfOptions = countryCode => ({
  pageSize: paperSizeFor(countryCode),
  printBackground: false,
  displayHeaderFooter: true,
  headerTemplate: "<span></span>",
  footerTemplate: FOOTER,
});

module.exports = { paperSizeFor, reportPdfFileName, reportPdfOptions };

/** The element the report is printed from; everything else in the page is hidden while printing. */
export const PRINT_ROOT_ID = "maroni-print-root";

/** Set on `<html>` only while the report waits to be printed. */
export const PRINTING_CLASS = "maroni-printing";

/**
 * The report's own look: black on white whatever the app's theme, no backgrounds, rules for the
 * table, digits of one width, and long or right-to-left values wrapping inside their cells. On
 * paper it is a page of its own; on screen (only the gallery shows it there) it sits on a sheet.
 * A constant: no value from the report ever goes into it.
 */
export const REPORT_CSS = `
.maroni-report {
  color: #000;
  background: #fff;
  color-scheme: light;
  font-family: var(--maroni-font-body, system-ui, sans-serif);
  font-size: 10pt;
  line-height: 1.45;
  font-synthesis: none;
  font-variant-numeric: tabular-nums;
  text-align: start;
  -webkit-font-smoothing: antialiased;
}
.maroni-report h1 {
  font-size: 16pt;
  line-height: 1.15;
  font-weight: 600;
  letter-spacing: -0.01em;
  margin: 0 0 10pt;
  text-wrap: balance;
  overflow-wrap: anywhere;
}
.maroni-report h2 {
  font-size: 11pt;
  line-height: 1.2;
  font-weight: 600;
  margin: 18pt 0 6pt;
  break-after: avoid;
}
.maroni-report p {
  margin: 0 0 4pt;
  max-width: 75ch;
}
.maroni-report dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 2pt 14pt;
  margin: 0;
}
.maroni-report dt {
  font-weight: 600;
}
.maroni-report dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.maroni-report ul {
  margin: 0;
  padding-inline-start: 14pt;
  max-width: 75ch;
}
.maroni-report li {
  margin: 0 0 3pt;
}
.maroni-report .maroni-report-accounts {
  list-style: none;
  padding: 0;
}
.maroni-report .maroni-report-accounts li {
  margin: 0;
}
.maroni-report table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 8.5pt;
  line-height: 1.35;
}
.maroni-report thead {
  display: table-header-group;
}
.maroni-report tr {
  break-inside: avoid;
}
.maroni-report th {
  font-weight: 600;
  text-align: start;
  vertical-align: bottom;
  padding: 0 4pt 4pt;
  border-bottom: 1pt solid #000;
}
.maroni-report td {
  vertical-align: top;
  padding: 4pt;
  border-bottom: 0.5pt solid #8c8c8c;
  overflow-wrap: anywhere;
}
.maroni-report th:first-child,
.maroni-report td:first-child {
  padding-inline-start: 0;
}
.maroni-report th:last-child,
.maroni-report td:last-child {
  padding-inline-end: 0;
}
.maroni-report .maroni-report-number {
  text-align: end;
}
.maroni-report .maroni-report-secondary {
  display: block;
  color: #333;
  font-size: 8pt;
}
.maroni-report table + p {
  margin-top: 6pt;
}
.maroni-report .maroni-report-nowrap {
  white-space: nowrap;
}
.maroni-report .maroni-report-id {
  word-break: break-all;
}
.maroni-report .maroni-report-hash {
  font-size: 7pt;
  word-break: break-all;
}
.maroni-report col.maroni-report-total-asset { width: 50%; }
.maroni-report col.maroni-report-total { width: 25%; }
.maroni-report col.maroni-report-date { width: 13%; }
.maroni-report col.maroni-report-what { width: 30%; }
.maroni-report col.maroni-report-party { width: 23%; }
.maroni-report col.maroni-report-amount { width: 14%; }
.maroni-report col.maroni-report-asset { width: 10%; }
.maroni-report col.maroni-report-fee { width: 10%; }
@media screen {
  .maroni-report {
    box-sizing: border-box;
    max-width: 210mm;
    margin: 0 auto;
    padding: 16mm 14mm;
  }
}
`;

/**
 * Only while the report waits to be printed: on screen it stays out of sight, and on paper it
 * is all there is. The page's backgrounds and scroll locks are lifted so that every page prints.
 * Page numbers are left to the browser's print header and footer, which number pages by default,
 * and to the desktop app's PDF footer.
 */
export const PRINT_VIEW_CSS = `
#${PRINT_ROOT_ID} {
  display: none;
}
@page {
  margin: 16mm 14mm;
}
@media print {
  html.${PRINTING_CLASS},
  html.${PRINTING_CLASS} body {
    background: #fff !important;
    color: #000 !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
    padding: 0 !important;
    margin: 0 !important;
  }
  html.${PRINTING_CLASS} body::before,
  html.${PRINTING_CLASS} body::after {
    display: none !important;
  }
  html.${PRINTING_CLASS} body > *:not(#${PRINT_ROOT_ID}) {
    display: none !important;
  }
  html.${PRINTING_CLASS} #${PRINT_ROOT_ID} {
    display: block;
  }
}
`;

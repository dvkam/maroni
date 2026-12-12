import { act, render, screen, within } from "@testing-library/react";
import { type ExportRecord, buildActivityReport } from "@maroni/core";
import { StrictMode } from "react";

import { ActivityReportDocument } from "./ActivityReportDocument";
import { ActivityReportPrintView } from "./ActivityReportPrintView";
import { PRINT_VIEW_CSS, REPORT_CSS } from "./reportStyles";

const ME = "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h";
const ALICE = "tz1Te4MXuNYxyyuPqmAQdnKwkD8ZgSF9M7d6";
const TOKEN = "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o";

// Text from outside the app that would be markup if it were ever parsed as such.
const HOSTILE = `<img src=x onerror="alert(1)"></style><script>alert(2)</script>'&`;
// A token named in a right-to-left script.
const RTL_NAME = "دينار رقمي";

const record = (fields: Partial<ExportRecord> = {}): ExportRecord => ({
  timestamp: "2026-03-01T10:00:00Z",
  level: 100,
  hash: "ooHash",
  operationId: 1,
  sourceId: 1,
  sourceOrder: 0,
  kind: "transaction",
  direction: "out",
  assetSymbol: "XTZ",
  assetContract: null,
  tokenId: null,
  amount: "1.5",
  amountUnit: "asset",
  feeXtz: "0.0004",
  bakerFeeXtz: "0.0004",
  storageFeeXtz: "0",
  counterparty: ALICE,
  status: "applied",
  network: "mainnet",
  ...fields,
});

const reportOf = (records: ExportRecord[], fields: { label?: string; networkName?: string } = {}) =>
  buildActivityReport({
    records,
    accounts: [{ address: ME, label: fields.label ?? "Main account" }],
    networkName: fields.networkName ?? "mainnet",
    fromDate: "2026-01-01",
    toDate: "2026-12-11",
    timeZone: "Europe/Berlin",
    producedAt: "2026-12-11T10:00:00.000Z",
  });

const hostileReport = () =>
  reportOf(
    [
      record({
        kind: "token_transfer",
        direction: "in",
        assetSymbol: HOSTILE,
        assetContract: TOKEN,
        tokenId: "0",
        counterparty: HOSTILE,
        hash: HOSTILE,
        feeXtz: "0",
      }),
      record({
        kind: "token_transfer",
        direction: "in",
        assetSymbol: RTL_NAME,
        assetContract: "KT1VaEsVNiBoA56eToEK6n6BcPgh1tdx9eXi",
        tokenId: "7",
        amount: "250",
        feeXtz: "0",
      }),
    ],
    { label: HOSTILE, networkName: HOSTILE }
  );

// The frame the print view waits for runs when the test says so.
let frames: FrameRequestCallback[];

beforeEach(() => {
  frames = [];
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn((callback: FrameRequestCallback) => frames.push(callback))
  );
  vi.stubGlobal(
    "cancelAnimationFrame",
    vi.fn((id: number) => {
      frames[id - 1] = () => {};
    })
  );
  document.title = "Maroni";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const runFrames = () => {
  act(() => {
    for (const frame of frames.splice(0)) {
      frame(0);
    }
  });
};

describe("<ActivityReportDocument />", () => {
  it("shows values from outside the app as text, never as markup", () => {
    const report = hostileReport();
    const { container } = render(<ActivityReportDocument report={report} />);
    const article = screen.getByTestId("activity-report");

    expect(container.querySelectorAll("img, script, iframe, object, embed, link")).toHaveLength(0);
    // The only stylesheet is the report's own, whole: a value cannot close it.
    const styles = container.querySelectorAll("style");
    expect([...styles].map(style => style.textContent)).toEqual([REPORT_CSS]);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(report.title);
    const [hostileRow] = within(screen.getByTestId("activity-report-rows"))
      .getAllByRole("row")
      .slice(1);
    expect(hostileRow?.textContent).toContain(`Received${HOSTILE}`);
    expect(
      [...article.querySelectorAll("bdi")].filter(bdi => bdi.textContent === HOSTILE).length
    ).toBeGreaterThanOrEqual(5);
  });

  it("keeps right-to-left names in their own cell and direction", () => {
    render(<ActivityReportDocument report={hostileReport()} />);

    const rtl = screen.getAllByText(RTL_NAME);
    expect(rtl.length).toBeGreaterThan(0);
    for (const element of rtl) {
      expect(element.tagName).toBe("BDI");
      expect(element.closest("td")).not.toBeNull();
    }
  });

  it("lays out a statement: header, how to read it, totals, the rows, and what it leaves out", () => {
    const report = reportOf([record(), record({ direction: "in", amount: "3", feeXtz: "0" })]);
    render(<ActivityReportDocument report={report} />);

    expect(
      screen.getAllByRole("heading", { level: 2 }).map(heading => heading.textContent)
    ).toEqual(["How to read this report", "Totals", "Activity", "Not included in this report"]);
    // In the title, and next to the address in the list of accounts.
    expect(screen.getAllByText("Main account")).toHaveLength(2);
    expect(screen.getByText(ME)).toBeInTheDocument();
    expect(screen.getByText("2026-12-11 11:00 UTC+1 with Maroni")).toBeInTheDocument();
    const columns = within(screen.getByTestId("activity-report-rows"))
      .getAllByRole("columnheader")
      .map(header => header.textContent);
    expect(columns).toEqual([
      "Date and time",
      "What happened (operation)",
      "Counterparty",
      "Amount",
      "Asset",
      "Fee (XTZ)",
    ]);
    const [sent, received] = within(screen.getByTestId("activity-report-rows"))
      .getAllByRole("row")
      .slice(1)
      .map(row =>
        within(row)
          .getAllByRole("cell")
          .map(cell => cell.textContent)
      );
    expect(sent).toEqual(["2026-03-0111:00 UTC+1", "SentooHash", ALICE, "−1.5", "XTZ", "0.0004"]);
    expect(received?.[3]).toBe("+3");
    expect(
      within(screen.getByTestId("activity-report-totals"))
        .getAllByRole("row")
        .map(row => row.textContent)
    ).toEqual(["AssetReceivedSent", "XTZ31.5"]);
    expect(screen.getByText("Fees paid: 0.0004 XTZ")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("activity-report-caveats"))
        .getAllByRole("listitem")
        .map(item => item.textContent)
    ).toEqual(report.caveats.map(({ text }) => text));
    expect(
      within(screen.getByTestId("activity-report-not-included"))
        .getAllByRole("listitem")
        .map(item => item.textContent)
    ).toEqual(report.notIncluded);
  });

  it("says there was no activity instead of showing an empty table", () => {
    render(<ActivityReportDocument report={reportOf([])} />);

    expect(screen.getByTestId("activity-report-empty")).toHaveTextContent(
      "There was no activity on this account in this period."
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Totals" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Not included in this report" })).toBeVisible();
  });
});

describe("<ActivityReportPrintView />", () => {
  it("puts the report in the page for printing and calls onReady once, after a frame", () => {
    const onReady = vi.fn<() => void>();
    const report = reportOf([record()]);
    const { unmount } = render(
      <StrictMode>
        <main>The app</main>
        <ActivityReportPrintView onReady={onReady} report={report} title="report-title" />
      </StrictMode>
    );

    const view = screen.getByTestId("activity-report-print-view");
    // Straight under <body>, where the print stylesheet looks for it.
    expect(view.parentElement).toBe(document.body);
    expect(view.id).toBe("maroni-print-root");
    expect(view.querySelector("style")?.textContent).toBe(PRINT_VIEW_CSS);
    expect(document.documentElement).toHaveClass("maroni-printing");
    expect(document.title).toBe("report-title");
    expect(onReady).not.toHaveBeenCalled();

    runFrames();
    expect(onReady).toHaveBeenCalledTimes(1);
    runFrames();
    expect(onReady).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.getElementById("maroni-print-root")).toBeNull();
    expect(document.documentElement).not.toHaveClass("maroni-printing");
    expect(document.title).toBe("Maroni");
  });

  it("does not call onReady when it leaves the page before the frame", () => {
    const onReady = vi.fn<() => void>();
    const { unmount } = render(
      <ActivityReportPrintView onReady={onReady} report={reportOf([])} title="report-title" />
    );

    unmount();
    runFrames();

    expect(onReady).not.toHaveBeenCalled();
    expect(document.documentElement).not.toHaveClass("maroni-printing");
  });

  it("hides the rest of the page only when printing, and only while it is mounted", () => {
    // jsdom applies no media queries, so the rules themselves are checked.
    expect(PRINT_VIEW_CSS).toContain("#maroni-print-root {\n  display: none;\n}");
    expect(PRINT_VIEW_CSS).toMatch(
      /@media print \{[\s\S]*html\.maroni-printing body > \*:not\(#maroni-print-root\) \{\n\s*display: none !important;/
    );
    // No background is needed to read the report: it never sets one apart from plain white.
    expect(REPORT_CSS.match(/background[^;]*;/g)).toEqual(["background: #fff;"]);
    expect(REPORT_CSS).toContain("break-inside: avoid;");
    expect(REPORT_CSS).toContain("display: table-header-group;");
    expect(REPORT_CSS).toContain("overflow-wrap: anywhere;");
  });
});

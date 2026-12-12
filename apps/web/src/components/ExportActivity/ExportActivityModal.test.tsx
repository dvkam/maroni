import {
  type Account,
  type ExportFileFormat,
  type ExportRecord,
  type ExportRequest,
  PRINTABLE_REPORT_MAX_ROWS,
  fetchExportRecords,
  mockImplicitAccount,
  serializeExportRecords,
} from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeStore,
  mockToast,
  networksActions,
} from "@maroni/state";
import { MAINNET, formatPkh } from "@maroni/tezos";

import { ExportActivityModal } from "./ExportActivityModal";
import { act, fireEvent, renderInModal, screen, userEvent, waitFor, within } from "../../testUtils";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  fetchExportRecords: vi.fn(),
}));

const first = mockImplicitAccount(0);
const second = mockImplicitAccount(1);

const record = (overrides: Partial<ExportRecord> = {}): ExportRecord => ({
  timestamp: "2026-05-01T10:00:00Z",
  level: 100,
  hash: "ooHash",
  operationId: 1,
  sourceId: 1,
  sourceOrder: 0,
  kind: "transaction",
  direction: "in",
  assetSymbol: "XTZ",
  assetContract: null,
  tokenId: null,
  amount: "1.5",
  amountUnit: "asset",
  feeXtz: "0",
  bakerFeeXtz: "0",
  storageFeeXtz: "0",
  counterparty: second.address.pkh,
  status: "applied",
  network: "mainnet",
  ...overrides,
});

// What the core states about the file it writes from these rows in this format.
const statedByCore = (records: ExportRecord[], format: ExportFileFormat) =>
  serializeExportRecords(records, format, {
    networkName: "mainnet",
    generatedAt: "2026-12-11T12:00:00.000Z",
    addresses: [],
  });

const listed = (testId: string) =>
  within(screen.getByTestId(testId))
    .getAllByRole("listitem")
    .map(item => item.textContent);

// An export that reports one page of rows and then waits until it is aborted.
const exportUntilAborted = (request: Omit<ExportRequest, "format">) =>
  new Promise<ExportRecord[]>((_, reject) => {
    request.onProgress?.({ fetched: 1000, page: 1 });
    request.signal?.addEventListener("abort", () => reject(request.signal?.reason));
  });

const lastRequest = () => vi.mocked(fetchExportRecords).mock.lastCall?.[0];

// jsdom's Blob has no text().
const readBlob = (blob: Blob) =>
  new Promise<string>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });

const readFirstBytes = (blob: Blob, count: number) =>
  new Promise<number[]>(resolve => {
    const reader = new FileReader();
    reader.onload = () => {
      const { result } = reader;
      resolve(result instanceof ArrayBuffer ? [...new Uint8Array(result, 0, count)] : []);
    };
    reader.readAsArrayBuffer(blob);
  });

const accountCheckbox = (account: Account) =>
  within(screen.getByRole("group", { name: "Accounts" })).getByRole("checkbox", {
    name: `${account.label} ${formatPkh(account.address.pkh)}`,
  });

let store: MaroniStore;
let savedFiles: { download: string; href: string }[];

beforeEach(() => {
  vi.stubEnv("TZ", "Europe/Berlin");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));

  store = makeStore();
  addTestAccount(store, first);
  addTestAccount(store, second);
  store.dispatch(accountsActions.setCurrent(first.address.pkh));
  store.dispatch(networksActions.setCurrent(MAINNET));

  savedFiles = [];
  URL.createObjectURL = vi.fn(() => "blob:export");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    savedFiles.push({ download: this.download, href: this.href });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const openDialog = () => renderInModal(<ExportActivityModal accounts={[first]} />, store);

const startExport = async (user: ReturnType<typeof userEvent.setup>) => {
  await act(() => user.click(screen.getByRole("button", { name: "Export" })));
};

describe("<ExportActivityModal />", () => {
  it("starts from the accounts the view shows, this year and the core's file formats", async () => {
    await openDialog();

    expect(screen.getByRole("heading", { name: "Export activity" })).toBeVisible();
    expect(screen.getByText("Network: Mainnet")).toBeVisible();
    expect(accountCheckbox(first)).toBeChecked();
    expect(accountCheckbox(second)).not.toBeChecked();
    expect(screen.getByLabelText("Time frame")).toHaveValue("this_year");
    expect(
      screen.getByText(
        "Dates are in your time zone. In UTC: 2025-12-31 23:00:00 to 2026-12-11 22:59:59 UTC."
      )
    ).toBeVisible();
    // Every format the core writes as a file, then the printable report.
    const formats = within(screen.getByLabelText("Format")).getAllByRole("option");
    expect(formats.map(option => option.getAttribute("value"))).toEqual([
      "csv_standard",
      "csv_koinly",
      "csv_cointracker",
      "json",
      "pdf_print",
    ]);
    expect(screen.getByLabelText("Format")).toHaveAccessibleDescription(
      "Every field of every row, for a spreadsheet."
    );
  });

  it("asks the core for the UTC bounds of the chosen local days", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchExportRecords).mockResolvedValue([]);
    await openDialog();

    await act(() => user.selectOptions(screen.getByLabelText("Time frame"), "custom"));
    // The clocks go forward on 29 March, so that day ends 23 hours after it starts.
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-03-29" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-03-29" } });
    await startExport(user);

    await waitFor(() => expect(fetchExportRecords).toHaveBeenCalledTimes(1));
    expect(lastRequest()).toMatchObject({
      addresses: [first.address.pkh],
      network: MAINNET,
      fromTimestamp: "2026-03-28T23:00:00Z",
      toTimestamp: "2026-03-29T21:59:59Z",
    });
  });

  it("refuses a start date after the end date", async () => {
    const user = userEvent.setup();
    await openDialog();

    await act(() => user.selectOptions(screen.getByLabelText("Time frame"), "custom"));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-05-02" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-05-01" } });

    expect(await screen.findByTestId("timeframe-error")).toHaveTextContent(
      "The start date is after the end date."
    );
    expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
    expect(fetchExportRecords).not.toHaveBeenCalled();
  });

  it("refuses an export without accounts", async () => {
    const user = userEvent.setup();
    await openDialog();

    await act(() => user.click(accountCheckbox(first)));

    expect(await screen.findByTestId("accounts-error")).toHaveTextContent(
      "Choose at least one account."
    );
    expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
  });

  it("shows the rows fetched and cancels through the core without saving a file", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchExportRecords).mockImplementation(exportUntilAborted);
    await openDialog();

    await startExport(user);

    expect(await screen.findByTestId("export-progress")).toHaveTextContent("1,000 rows fetched");
    expect(screen.getByTestId("export-announcer")).toHaveTextContent(
      "Export started. This can take a few minutes."
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());

    await act(() => user.click(screen.getByRole("button", { name: "Cancel" })));

    expect(lastRequest()?.signal?.aborted).toBe(true);
    expect(screen.getByTestId("export-outcome")).toHaveTextContent(
      "Export cancelled. No file was saved."
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Export" })).toHaveFocus());
    expect(savedFiles).toEqual([]);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("cancels the export when the dialog closes", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchExportRecords).mockImplementation(exportUntilAborted);
    await openDialog();

    await startExport(user);
    await screen.findByTestId("export-progress");
    await act(() => user.click(screen.getByRole("button", { name: "Close" })));

    await waitFor(() => expect(lastRequest()?.signal?.aborted).toBe(true));
    expect(savedFiles).toEqual([]);
  });

  it("starts only one export at a time", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchExportRecords).mockImplementation(exportUntilAborted);
    await openDialog();

    await act(() => user.dblClick(screen.getByRole("button", { name: "Export" })));

    await screen.findByTestId("export-progress");
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
    expect(fetchExportRecords).toHaveBeenCalledTimes(1);
  });

  it("saves one named file and lists what the core says the file leaves out", async () => {
    const user = userEvent.setup();
    const records = [
      record(),
      record({
        sourceId: 2,
        sourceOrder: 1,
        assetSymbol: "KT1Token:0",
        assetContract: "KT1Token",
        tokenId: "0",
        amount: "5216",
        amountUnit: "base_units",
      }),
    ];
    vi.mocked(fetchExportRecords).mockResolvedValue(records);
    await openDialog();

    await startExport(user);

    const filename = `maroni-activity-${first.address.pkh}-mainnet-2026-01-01-to-2026-12-11-standard.csv`;
    expect(await screen.findByTestId("export-filename")).toHaveTextContent(filename);
    expect(lastRequest()).toMatchObject({
      fromTimestamp: "2025-12-31T23:00:00Z",
      toTimestamp: "2026-12-11T22:59:59Z",
    });
    expect(savedFiles).toEqual([{ download: filename, href: "blob:export" }]);
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0]?.[0];
    expect(blob).toBeInstanceOf(Blob);
    expect((blob as Blob).type).toBe("text/csv");
    // UTF-8 with a byte order mark, which a text reader takes off before the header.
    expect(await readFirstBytes(blob as Blob, 4)).toEqual([0xef, 0xbb, 0xbf, "t".charCodeAt(0)]);
    expect(await readBlob(blob as Blob)).toMatch(/^timestamp,level,hash,/);

    const summary = screen.getByTestId("export-summary");
    expect(summary).toHaveTextContent("2 rows");
    expect(summary).toHaveTextContent("2026-01-01 to 2026-12-11, in your time zone");
    expect(summary).toHaveTextContent("Format: CSV with every column");
    // The summary names the network as the app does; the file name keeps its stored name.
    expect(summary).toHaveTextContent("Network: Mainnet");
    const stated = statedByCore(records, "csv_standard");
    expect(stated.caveats.map(({ kind }) => kind)).toEqual(["base_units", "utc"]);
    expect(listed("export-caveats")).toEqual(stated.caveats.map(({ text }) => text));
    expect(stated.notIncluded.length).toBeGreaterThan(0);
    expect(listed("export-not-included")).toEqual(stated.notIncluded);
    expect(screen.getByRole("button", { name: "Done" })).toHaveFocus();
    expect(screen.getByTestId("export-announcer")).toHaveTextContent(
      `Export finished. 2 rows saved to ${filename}.`
    );
  });

  it("names the tax layout and explains how it groups rows", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchExportRecords).mockResolvedValue([record()]);
    await openDialog();

    await act(() => user.click(accountCheckbox(second)));
    await act(() => user.selectOptions(screen.getByLabelText("Format"), "csv_koinly"));
    await startExport(user);

    expect(await screen.findByTestId("export-filename")).toHaveTextContent(
      "maroni-activity-2-accounts-mainnet-2026-01-01-to-2026-12-11-koinly.csv"
    );
    expect(lastRequest()?.addresses).toEqual([first.address.pkh, second.address.pkh]);
    const stated = statedByCore([record()], "csv_koinly");
    expect(stated.caveats.map(({ kind }) => kind)).toEqual(["tax_layout", "utc"]);
    expect(listed("export-caveats")).toEqual(stated.caveats.map(({ text }) => text));
  });

  it("saves nothing and says so when the time frame has no activity", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchExportRecords).mockResolvedValue([]);
    await openDialog();

    await startExport(user);

    expect(await screen.findByTestId("export-outcome")).toHaveTextContent(
      "There is no activity in this time frame. No file was saved."
    );
    expect(savedFiles).toEqual([]);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  describe("printable report", () => {
    const REPORT_TITLE = `maroni-activity-${first.address.pkh}-mainnet-2026-01-01-to-2026-12-11-report`;

    type AtPrint = { title: string; printing: boolean; heading: string | null | undefined };
    let atPrint: AtPrint[];
    const print = vi.fn<() => void>();

    beforeEach(() => {
      atPrint = [];
      document.title = "Maroni";
      // What the page holds when the browser's print dialog takes it.
      print.mockImplementation(() => {
        const view = document.getElementById("maroni-print-root");
        atPrint.push({
          title: document.title,
          printing: document.documentElement.classList.contains("maroni-printing"),
          heading: view?.querySelector("h1")?.textContent,
        });
      });
      vi.spyOn(window, "print").mockImplementation(print);
    });

    const choosePrintableReport = async (user: ReturnType<typeof userEvent.setup>) => {
      await act(() => user.selectOptions(screen.getByLabelText("Format"), "pdf_print"));
    };

    it("describes the report and its limit where the formats are chosen", async () => {
      const user = userEvent.setup();
      await openDialog();

      await choosePrintableReport(user);

      expect(screen.getByLabelText("Format")).toHaveAccessibleDescription(
        "A statement to read, print or save as a PDF, with totals. Up to 5,000 rows."
      );
    });

    it("opens the print dialog once on the report alone, then puts the page back as it was", async () => {
      const user = userEvent.setup();
      vi.mocked(fetchExportRecords).mockResolvedValue([record(), record({ direction: "out" })]);
      await openDialog();

      await choosePrintableReport(user);
      await startExport(user);

      await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
      expect(atPrint).toEqual([
        { title: REPORT_TITLE, printing: true, heading: `Activity of ${first.label} on Mainnet` },
      ]);
      expect(await screen.findByTestId("export-printed")).toHaveTextContent(
        "The report went to your browser’s print dialog."
      );
      // Nothing of the report stays behind, and nothing was downloaded.
      expect(document.getElementById("maroni-print-root")).toBeNull();
      expect(document.documentElement).not.toHaveClass("maroni-printing");
      expect(document.title).toBe("Maroni");
      expect(savedFiles).toEqual([]);
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(print).toHaveBeenCalledTimes(1);

      expect(screen.getByTestId("export-summary")).toHaveTextContent("Format: Printable report");
      expect(
        screen.getByRole("heading", { name: "Before you use this report for taxes" })
      ).toBeVisible();
      expect(listed("export-caveats")).toEqual([
        "Times are in the Europe/Berlin time zone, each with its offset from UTC.",
      ]);
      expect(listed("export-not-included")).toEqual(
        statedByCore([record()], "csv_standard").notIncluded
      );
      expect(screen.getByRole("button", { name: "Done" })).toHaveFocus();
      expect(screen.getByTestId("export-announcer")).toHaveTextContent(
        "Report of 2 rows sent to the print dialog. Print it there or save it as a PDF."
      );
    });

    it("prints a report that says there was no activity rather than saving nothing", async () => {
      const user = userEvent.setup();
      vi.mocked(fetchExportRecords).mockResolvedValue([]);
      let emptyText: string | null | undefined;
      print.mockImplementation(() => {
        emptyText = document.querySelector('[data-testid="activity-report-empty"]')?.textContent;
      });
      await openDialog();

      await choosePrintableReport(user);
      await startExport(user);

      await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
      expect(emptyText).toBe("There was no activity on this account in this period.");
      expect(await screen.findByTestId("export-printed")).toBeVisible();
      expect(screen.queryByTestId("export-outcome")).not.toBeInTheDocument();
    });

    it("prints nothing for more rows than a report holds and asks for a shorter time frame", async () => {
      const user = userEvent.setup();
      // One row object many times over: the dialog stops at the count, before building anything.
      const row = record();
      vi.mocked(fetchExportRecords).mockResolvedValue(
        Array.from({ length: PRINTABLE_REPORT_MAX_ROWS + 1 }, () => row)
      );
      await openDialog();

      await choosePrintableReport(user);
      await startExport(user);

      expect(await screen.findByTestId("export-outcome")).toHaveTextContent(
        "This time frame has more than 5,000 rows, the most a printable report holds. Choose a " +
          "shorter time frame, or a CSV format."
      );
      expect(print).not.toHaveBeenCalled();
      expect(document.getElementById("maroni-print-root")).toBeNull();
      await waitFor(() => expect(screen.getByRole("button", { name: "Export" })).toHaveFocus());
      expect(screen.getByTestId("export-announcer")).toHaveTextContent(
        "This time frame has more than 5,000 rows"
      );
    });
  });

  it("reports a failure and leaves the form usable", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchExportRecords).mockRejectedValue(new Error("Rate limited"));
    await openDialog();

    await startExport(user);

    expect(await screen.findByTestId("export-outcome")).toHaveTextContent(
      "The export did not finish. No file was saved."
    );
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ status: "error" }));
    expect(savedFiles).toEqual([]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Export" })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Export" })).toHaveFocus();
  });
});

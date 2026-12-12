import { useDynamicModalContext } from "@maroni/components";
import {
  type Account,
  type ExportRecord,
  type ExportRequest,
  fetchExportRecords,
  mockImplicitAccount,
  serializeExportRecords,
} from "@maroni/core";
import { type MaroniStore, addTestAccount, makeStore, networksActions } from "@maroni/state";
import { MAINNET, formatPkh } from "@maroni/tezos";

import { ExportActivityModal } from "./ExportActivityModal";
import {
  act,
  dynamicModalContextMock,
  renderHook,
  screen,
  userEvent,
  waitFor,
  within,
} from "../../mocks/testUtils";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  fetchExportRecords: vi.fn(),
}));

const first = mockImplicitAccount(0);
const second = mockImplicitAccount(1);

const record: ExportRecord = {
  timestamp: "2023-02-01T10:00:00Z",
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
  amount: "2",
  amountUnit: "asset",
  feeXtz: "0.001",
  bakerFeeXtz: "0.001",
  storageFeeXtz: "0",
  counterparty: second.address.pkh,
  status: "applied",
  network: "mainnet",
};

// What the core states about the file it writes from these rows in the standard CSV format.
const statedByCore = (records: ExportRecord[]) =>
  serializeExportRecords(records, "csv_standard", {
    networkName: "mainnet",
    generatedAt: "2023-03-27T14:15:09.000Z",
    addresses: [],
  });

const listed = (testId: string) =>
  within(screen.getByTestId(testId))
    .getAllByRole("listitem")
    .map(item => item.textContent);

const lastRequest = () => vi.mocked(fetchExportRecords).mock.lastCall?.[0];

const accountCheckbox = (account: Account) =>
  screen.getByRole("checkbox", {
    name: `${account.label} ${formatPkh(account.address.pkh)}`,
  });

let store: MaroniStore;
let savedFiles: string[];

beforeEach(() => {
  // The desktop tests run at 2023-03-27T14:15:09Z; the clocks in Berlin went forward the day before.
  vi.stubEnv("TZ", "Europe/Berlin");
  store = makeStore();
  addTestAccount(store, first);
  addTestAccount(store, second);
  store.dispatch(networksActions.setCurrent(MAINNET));

  savedFiles = [];
  URL.createObjectURL = vi.fn(() => "blob:export");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    savedFiles.push(this.download);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const openDialog = async (accounts: Account[]) => {
  const { result } = renderHook(() => useDynamicModalContext(), { store });
  await act(() => result.current.openWith(<ExportActivityModal accounts={accounts} />));
};

describe("<ExportActivityModal />", () => {
  it("starts from the accounts the view shows, this year and the core's file formats", async () => {
    await openDialog([first, second]);

    expect(screen.getByRole("heading", { name: "Export activity" })).toBeVisible();
    expect(
      screen.getByText("Save the activity of your accounts on Mainnet as a file.")
    ).toBeVisible();
    expect(accountCheckbox(first)).toBeChecked();
    expect(accountCheckbox(second)).toBeChecked();
    expect(screen.getByLabelText("Time frame")).toHaveValue("this_year");
    expect(
      within(screen.getByLabelText("Format"))
        .getAllByRole("option")
        .map(option => option.getAttribute("value"))
    ).toEqual(["csv_standard", "csv_koinly", "csv_cointracker", "json", "pdf_print"]);
  });

  it("saves the file through a download and lists what it leaves out", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchExportRecords).mockResolvedValue([record]);
    await openDialog([first, second]);

    await act(() => user.click(screen.getByRole("button", { name: "Export" })));

    const filename = "maroni-activity-2-accounts-mainnet-2023-01-01-to-2023-03-27-standard.csv";
    expect(await screen.findByTestId("export-filename")).toHaveTextContent(filename);
    expect(lastRequest()).toMatchObject({
      addresses: [first.address.pkh, second.address.pkh],
      fromTimestamp: "2022-12-31T23:00:00Z",
      toTimestamp: "2023-03-27T21:59:59Z",
    });
    expect(savedFiles).toEqual([filename]);
    // One row is said in the singular. The summary names the network as the app does; the file
    // name above keeps its stored name.
    expect(listed("export-summary").slice(0, 1)).toEqual(["1 row"]);
    expect(screen.getByTestId("export-summary")).toHaveTextContent("Network: Mainnet");
    const stated = statedByCore([record]);
    expect(listed("export-caveats")).toEqual(stated.caveats.map(({ text }) => text));
    expect(stated.notIncluded.length).toBeGreaterThan(0);
    expect(listed("export-not-included")).toEqual(stated.notIncluded);

    await act(() => user.click(screen.getByRole("button", { name: "Done" })));
    expect(dynamicModalContextMock.onClose).toHaveBeenCalled();
  });

  it("cancels through the core and saves nothing", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchExportRecords).mockImplementation(
      (request: Omit<ExportRequest, "format">) =>
        new Promise((_, reject) => {
          request.onProgress?.({ fetched: 2500, page: 3 });
          request.signal?.addEventListener("abort", () => reject(request.signal?.reason));
        })
    );
    await openDialog([first]);

    await act(() => user.click(screen.getByRole("button", { name: "Export" })));
    expect(await screen.findByTestId("export-progress")).toHaveTextContent("2,500 rows fetched");
    await act(() => user.click(screen.getByRole("button", { name: "Cancel" })));

    expect(lastRequest()?.signal?.aborted).toBe(true);
    expect(screen.getByTestId("export-outcome")).toHaveTextContent(
      "Export cancelled. No file was saved."
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Export" })).toBeEnabled());
    expect(savedFiles).toEqual([]);
  });

  describe("printable report", () => {
    const SUGGESTED = `maroni-activity-${first.address.pkh}-mainnet-2023-01-01-to-2023-03-27-report.pdf`;
    type Answer = Awaited<ReturnType<Window["electronAPI"]["saveReportAsPdf"]>>;
    const saveReportAsPdf = vi.fn<(suggestedName: string) => Promise<Answer>>();
    // Whether the page showed the report, and only it, when the main process printed it.
    let printedReport: (string | null | undefined)[];

    beforeEach(() => {
      printedReport = [];
      saveReportAsPdf.mockImplementation(() => {
        const printing = document.documentElement.classList.contains("maroni-printing");
        printedReport.push(
          printing
            ? document.getElementById("maroni-print-root")?.querySelector("h1")?.textContent
            : null
        );
        return Promise.resolve({ status: "saved", filename: "statement.pdf" });
      });
      vi.stubGlobal("electronAPI", { saveReportAsPdf });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    const exportReport = async () => {
      const user = userEvent.setup();
      await openDialog([first]);
      await act(() => user.selectOptions(screen.getByLabelText("Format"), "pdf_print"));
      expect(screen.getByLabelText("Format")).toHaveAccessibleDescription(
        "A statement to read, print or save as a PDF, with totals. Up to 5,000 rows."
      );
      await act(() => user.click(screen.getByRole("button", { name: "Export" })));
    };

    it("asks the main process once to save the page as a PDF while it shows the report", async () => {
      vi.mocked(fetchExportRecords).mockResolvedValue([record]);

      await exportReport();

      expect(await screen.findByTestId("export-filename")).toHaveTextContent("statement.pdf");
      expect(saveReportAsPdf.mock.calls).toEqual([[SUGGESTED]]);
      expect(printedReport).toEqual([`Activity of ${first.label} on Mainnet`]);
      // The report leaves the page once the PDF is saved; nothing went to a download.
      expect(document.getElementById("maroni-print-root")).toBeNull();
      expect(document.documentElement).not.toHaveClass("maroni-printing");
      expect(savedFiles).toEqual([]);
      expect(screen.getByTestId("export-summary")).toHaveTextContent("Format: Printable report");
      expect(listed("export-caveats")).toEqual([
        "Times are in the Europe/Berlin time zone, each with its offset from UTC.",
      ]);
      expect(listed("export-not-included")).toEqual(statedByCore([record]).notIncluded);
      expect(screen.getByRole("button", { name: "Done" })).toHaveFocus();
      expect(screen.getByTestId("export-announcer")).toHaveTextContent(
        "Export finished. 1 row saved to statement.pdf."
      );
    });

    it.each([
      ["cancelled", "Export cancelled. No file was saved."],
      ["failed", "The export did not finish. No file was saved."],
    ] as const)("says so when saving the PDF was %s", async (status, message) => {
      vi.mocked(fetchExportRecords).mockResolvedValue([record]);
      saveReportAsPdf.mockResolvedValue({ status });

      await exportReport();

      expect(await screen.findByTestId("export-outcome")).toHaveTextContent(message);
      expect(screen.getByTestId("export-announcer")).toHaveTextContent(message);
      expect(document.getElementById("maroni-print-root")).toBeNull();
      await waitFor(() => expect(screen.getByRole("button", { name: "Export" })).toHaveFocus());
    });

    it("reports a failure when the main process refuses", async () => {
      vi.mocked(fetchExportRecords).mockResolvedValue([]);
      saveReportAsPdf.mockRejectedValue(new Error("Request refused"));

      await exportReport();

      expect(await screen.findByTestId("export-outcome")).toHaveTextContent(
        "The export did not finish. No file was saved."
      );
      expect(saveReportAsPdf).toHaveBeenCalledTimes(1);
    });
  });
});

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
      screen.getByText("Save the activity of your accounts on mainnet as a file.")
    ).toBeVisible();
    expect(accountCheckbox(first)).toBeChecked();
    expect(accountCheckbox(second)).toBeChecked();
    expect(screen.getByLabelText("Time frame")).toHaveValue("this_year");
    expect(
      within(screen.getByLabelText("Format"))
        .getAllByRole("option")
        .map(option => option.getAttribute("value"))
    ).toEqual(["csv_standard", "csv_koinly", "csv_cointracker", "json"]);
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
    expect(screen.getByTestId("export-summary")).toHaveTextContent("1 rows");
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
});

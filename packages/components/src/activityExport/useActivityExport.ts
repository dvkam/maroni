import {
  type ActivityReport,
  type ExportFormat,
  type ExportRecord,
  PRINTABLE_REPORT_MAX_ROWS,
  buildActivityReport,
  fetchExportRecords,
  serializeExportRecords,
} from "@maroni/core";
import { useAsyncActionHandler } from "@maroni/state";
import { type Network, type RawPkh, networkDisplayName } from "@maroni/tezos";
import { useEffect, useRef, useState } from "react";

import { exportFileName, saveFile } from "./exportFile";
import { type ResolvedTimeframe } from "./timeframe";

export type ActivityExportRequest = {
  readonly addresses: readonly RawPkh[];
  readonly network: Network;
  readonly timeframe: ResolvedTimeframe;
  readonly format: ExportFormat;
  /** The names the wallet gives the accounts, by address; the printable report shows them. */
  readonly accountLabels?: Readonly<Record<string, string>> | undefined;
};

export type ActivityExportResult = {
  readonly filename: string;
  /**
   * `file`: saved under `filename`. `print`: the printable report went to the browser's print
   * dialog, where the person printed it, saved it as a PDF or closed the dialog.
   */
  readonly delivery: "file" | "print";
  /** Rows in the file, not counting a header. */
  readonly rowCount: number;
  /** The network as a person reads its name (networkDisplayName). */
  readonly networkName: string;
  readonly timeframe: ResolvedTimeframe;
  readonly format: ExportFormat;
  /** How to read this particular file, as the core states it for the file it wrote. */
  readonly caveats: readonly string[];
  /** Activity that no export contains, as the core lists it. */
  readonly notIncluded: readonly string[];
};

/** How the last export ended when it ended without a file. */
export type ActivityExportOutcome = "cancelled" | "empty" | "failed" | "too_long";

export type ActivityExportState =
  | { readonly status: "idle"; readonly outcome?: ActivityExportOutcome }
  | { readonly status: "running"; readonly fetched: number }
  /** The printable report is in the page, waiting for the app to print it. */
  | { readonly status: "printing"; readonly report: ActivityReport; readonly title: string }
  | { readonly status: "done"; readonly result: ActivityExportResult };

/** What became of a printable report the app handed on. */
export type ReportDelivery =
  /** The browser's print dialog showed it and has closed. */
  | { readonly status: "printed" }
  /** Saved as a PDF under this name. */
  | { readonly status: "saved"; readonly filename: string }
  | { readonly status: "cancelled" }
  | { readonly status: "failed" };

/**
 * Prints the report the page shows, or saves it as a PDF, and says how that ended. Called once
 * the report is laid out in the page; `filename` is the name to suggest for a saved file.
 */
export type DeliverReport = (filename: string) => Promise<ReportDelivery>;

export const formatRowCount = (count: number): string => count.toLocaleString("en-US");

/** A count of rows with its noun: "1 row", "2,500 rows". */
export const formatRows = (count: number): string =>
  `${formatRowCount(count)} ${count === 1 ? "row" : "rows"}`;

export const OUTCOME_MESSAGES: Readonly<Record<ActivityExportOutcome, string>> = {
  cancelled: "Export cancelled. No file was saved.",
  empty: "There is no activity in this time frame. No file was saved.",
  failed: "The export did not finish. No file was saved.",
  too_long:
    `This time frame has more than ${formatRowCount(PRINTABLE_REPORT_MAX_ROWS)} rows, the most ` +
    "a printable report holds. Choose a shorter time frame, or a CSV format.",
};

/** Shown while an export passes the size at which the core asks callers to warn. */
export const LARGE_EXPORT_NOTE =
  "This is a large export. The file is built in memory, so saving it can take a moment.";

// A screen reader hears the count at most this often; the visible count follows every page.
const ANNOUNCE_EVERY_MS = 5000;

// Rows of a CSV file after its header. A quoted cell can hold a line break that ends no row.
const csvRowCount = (content: string): number => {
  let rows = 0;
  let quoted = false;
  for (const character of content) {
    if (character === '"') {
      quoted = !quoted;
    } else if (character === "\n" && !quoted) {
      rows += 1;
    }
  }
  return Math.max(rows - 1, 0);
};

const extensionOf = (filename: string) => filename.slice(filename.lastIndexOf(".") + 1);

// The time zone the dialog's dates are in, which the report shows its times in.
const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

type Run = { controller: AbortController | null; announcedAt: number };

/** A printable report in the page, and what to show once it has been handed on. */
type PendingReport = { result: ActivityExportResult; handedOn: boolean };

/**
 * Runs one activity export at a time: fetches the history through the core, then writes the file
 * and hands it to the browser's download, or puts the printable report in the page for
 * `deliverReport` to print or save. Cancelling, or unmounting the component that uses it, aborts
 * the requests; nothing is saved unless the whole export succeeded.
 */
export const useActivityExport = ({ deliverReport }: { deliverReport: DeliverReport }) => {
  const [state, setState] = useState<ActivityExportState>({ status: "idle" });
  // For assistive technology: what changed, without a message for every page of rows.
  const [announcement, setAnnouncement] = useState("");
  // Busy from the first request until the last one has settled, also after a cancel.
  const { isLoading: isBusy, handleAsyncAction } = useAsyncActionHandler();
  const runRef = useRef<Run>({ controller: null, announcedAt: 0 });
  const pendingRef = useRef<PendingReport | null>(null);

  useEffect(() => {
    const run = runRef.current;
    return () => run.controller?.abort();
  }, []);

  const end = (outcome: ActivityExportOutcome) => {
    setState({ status: "idle", outcome });
    setAnnouncement(OUTCOME_MESSAGES[outcome]);
  };

  const prepareReport = (request: ActivityExportRequest, records: readonly ExportRecord[]) => {
    const { addresses, network, timeframe, format, accountLabels } = request;
    if (records.length > PRINTABLE_REPORT_MAX_ROWS) {
      end("too_long");
      return;
    }
    const report = buildActivityReport({
      records,
      accounts: addresses.map(address => ({ address, label: accountLabels?.[address] })),
      networkName: networkDisplayName(network),
      fromDate: timeframe.fromDate,
      toDate: timeframe.toDate,
      timeZone: localTimeZone(),
      producedAt: new Date().toISOString(),
    });
    const filename = exportFileName({
      addresses,
      networkName: network.name,
      timeframe,
      format,
      extension: "pdf",
    });
    pendingRef.current = {
      handedOn: false,
      result: {
        filename,
        delivery: "print",
        rowCount: records.length,
        networkName: networkDisplayName(network),
        timeframe,
        format,
        caveats: report.caveats.map(caveat => caveat.text),
        notIncluded: report.notIncluded,
      },
    };
    setState({ status: "printing", report, title: filename.slice(0, -".pdf".length) });
  };

  const execute = async (request: ActivityExportRequest, controller: AbortController) => {
    const run = runRef.current;
    const { signal } = controller;
    const { addresses, network, timeframe, format } = request;

    // A failure shows a toast and goes to the error log, like any failed action in the app.
    const records = await handleAsyncAction(async () => {
      try {
        return await fetchExportRecords({
          addresses,
          network,
          fromTimestamp: timeframe.fromTimestamp,
          toTimestamp: timeframe.toTimestamp,
          signal,
          onProgress: ({ fetched }) => {
            if (signal.aborted) {
              return;
            }
            setState({ status: "running", fetched });
            const now = Date.now();
            if (now - run.announcedAt >= ANNOUNCE_EVERY_MS) {
              run.announcedAt = now;
              setAnnouncement(`${formatRows(fetched)} fetched so far.`);
            }
          },
        });
      } catch (error) {
        if (signal.aborted) {
          return null;
        }
        throw error;
      }
    });

    if (signal.aborted || records === null) {
      return;
    }
    if (records === undefined) {
      end("failed");
      return;
    }

    // A report says so when the period has no activity, so it is printed whatever it holds.
    if (format === "pdf_print") {
      prepareReport(request, records);
      return;
    }

    // The file and its name keep the stored name of the network, which other tools read.
    const artifact = serializeExportRecords(records, format, {
      networkName: network.name,
      generatedAt: new Date().toISOString(),
      addresses,
    });
    const rowCount = format === "json" ? records.length : csvRowCount(artifact.content);
    if (rowCount === 0) {
      end("empty");
      return;
    }

    const filename = exportFileName({
      addresses,
      networkName: network.name,
      timeframe,
      format,
      extension: extensionOf(artifact.filename),
    });
    saveFile({ content: artifact.content, filename, mimeType: artifact.mimeType });
    setState({
      status: "done",
      result: {
        filename,
        delivery: "file",
        rowCount,
        networkName: networkDisplayName(network),
        timeframe,
        format,
        caveats: artifact.caveats.map(caveat => caveat.text),
        notIncluded: artifact.notIncluded,
      },
    });
    setAnnouncement(`Export finished. ${formatRows(rowCount)} saved to ${filename}.`);
  };

  const start = (request: ActivityExportRequest) => {
    const run = runRef.current;
    if (run.controller !== null || pendingRef.current !== null) {
      return;
    }
    const controller = new AbortController();
    run.controller = controller;
    run.announcedAt = Date.now();
    setState({ status: "running", fetched: 0 });
    setAnnouncement("Export started. This can take a few minutes.");
    void execute(request, controller)
      .catch(() => {
        // Writing the file failed after the history arrived; nothing was handed to the download.
        pendingRef.current = null;
        end("failed");
      })
      .finally(() => {
        run.controller = null;
      });
  };

  const handOn = async (pending: PendingReport) => {
    let delivery: ReportDelivery;
    try {
      delivery = await deliverReport(pending.result.filename);
    } catch {
      delivery = { status: "failed" };
    }
    pendingRef.current = null;
    const { result } = pending;
    switch (delivery.status) {
      case "printed":
        setState({ status: "done", result });
        setAnnouncement(
          `Report of ${formatRows(result.rowCount)} sent to the print dialog. Print it there or ` +
            "save it as a PDF."
        );
        return;
      case "saved":
        setState({
          status: "done",
          result: { ...result, filename: delivery.filename, delivery: "file" },
        });
        setAnnouncement(
          `Export finished. ${formatRows(result.rowCount)} saved to ${delivery.filename}.`
        );
        return;
      case "cancelled":
      case "failed":
        end(delivery.status);
    }
  };

  /** Called by the report's print view once the report is laid out; hands it on once. */
  const reportReady = () => {
    const pending = pendingRef.current;
    if (pending === null || pending.handedOn) {
      return;
    }
    pending.handedOn = true;
    void handOn(pending);
  };

  const cancel = () => {
    const { controller } = runRef.current;
    if (controller === null || controller.signal.aborted) {
      return;
    }
    controller.abort();
    end("cancelled");
  };

  /** Back to the form after a finished export. */
  const reset = () => setState({ status: "idle" });

  return { state, announcement, isBusy, start, cancel, reset, reportReady };
};

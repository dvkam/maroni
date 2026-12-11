import { type ExportRecord, fetchExportRecords, serializeExportRecords } from "@maroni/core";
import { useAsyncActionHandler } from "@maroni/state";
import { type Network, type RawPkh } from "@maroni/tezos";
import { useEffect, useRef, useState } from "react";

import { type ExportFileFormat, exportFileName, isTaxLayout, saveFile } from "./exportFile";
import { type ResolvedTimeframe } from "./timeframe";

export type ActivityExportRequest = {
  readonly addresses: readonly RawPkh[];
  readonly network: Network;
  readonly timeframe: ResolvedTimeframe;
  readonly format: ExportFileFormat;
};

export type ActivityExportResult = {
  readonly filename: string;
  /** Rows in the file, not counting a header. */
  readonly rowCount: number;
  readonly networkName: string;
  readonly timeframe: ResolvedTimeframe;
  readonly format: ExportFileFormat;
  /** How to read this particular file. */
  readonly caveats: readonly string[];
  /** Activity that no export contains, as the core lists it. */
  readonly notIncluded: readonly string[];
};

/** How the last export ended when it ended without a file. */
export type ActivityExportOutcome = "cancelled" | "empty" | "failed";

export type ActivityExportState =
  | { readonly status: "idle"; readonly outcome?: ActivityExportOutcome }
  | { readonly status: "running"; readonly fetched: number }
  | { readonly status: "done"; readonly result: ActivityExportResult };

export const OUTCOME_MESSAGES: Readonly<Record<ActivityExportOutcome, string>> = {
  cancelled: "Export cancelled. No file was saved.",
  empty: "There is no activity in this time frame. No file was saved.",
  failed: "The export did not finish. No file was saved.",
};

/** Shown while an export passes the size at which the core asks callers to warn. */
export const LARGE_EXPORT_NOTE =
  "This is a large export. The file is built in memory, so saving it can take a moment.";

export const formatRowCount = (count: number): string => count.toLocaleString("en-US");

// A screen reader hears the count at most this often; the visible count follows every page.
const ANNOUNCE_EVERY_MS = 5000;

const BASE_UNITS_CAVEAT =
  "Some token amounts are in the token's smallest unit because its decimals are unknown. " +
  "They are marked as such and are not whole tokens.";
const TAX_LAYOUT_CAVEAT =
  "This layout lists what moved in or out, with fees. Moves between the accounts in this " +
  "export, delegations and staking appear only as their fees, and a swap is one line.";
const UTC_CAVEAT = "Times in the file are in UTC.";
const NOT_INCLUDED_FALLBACK =
  "Some kinds of activity are not included. The JSON format lists which.";

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item: unknown) => typeof item === "string");

// The core states what an export leaves out only inside its JSON output, so that is where the
// list is read from: the dialog then shows exactly what the core reports.
const notIncludedByCore = (): readonly string[] => {
  const { content } = serializeExportRecords([], "json", {
    networkName: "",
    generatedAt: new Date(0).toISOString(),
    addresses: [],
  });
  const parsed: unknown = JSON.parse(content);
  const list =
    typeof parsed === "object" && parsed !== null && "notIncluded" in parsed
      ? parsed.notIncluded
      : undefined;
  return isStringList(list) && list.length > 0 ? list : [NOT_INCLUDED_FALLBACK];
};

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

const caveatsOf = (records: readonly ExportRecord[], format: ExportFileFormat): string[] => [
  ...(records.some(record => record.amountUnit === "base_units") ? [BASE_UNITS_CAVEAT] : []),
  ...(isTaxLayout(format) ? [TAX_LAYOUT_CAVEAT] : []),
  UTC_CAVEAT,
];

const extensionOf = (filename: string) => filename.slice(filename.lastIndexOf(".") + 1);

type Run = { controller: AbortController | null; announcedAt: number };

/**
 * Runs one activity export at a time: fetches the history through the core, writes the file and
 * hands it to the browser's download. Cancelling, or unmounting the component that uses it,
 * aborts the requests; nothing is saved unless the whole export succeeded.
 */
export const useActivityExport = () => {
  const [state, setState] = useState<ActivityExportState>({ status: "idle" });
  // For assistive technology: what changed, without a message for every page of rows.
  const [announcement, setAnnouncement] = useState("");
  // Busy from the first request until the last one has settled, also after a cancel.
  const { isLoading: isBusy, handleAsyncAction } = useAsyncActionHandler();
  const runRef = useRef<Run>({ controller: null, announcedAt: 0 });

  useEffect(() => {
    const run = runRef.current;
    return () => run.controller?.abort();
  }, []);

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
              setAnnouncement(`${formatRowCount(fetched)} rows fetched so far.`);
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
      setState({ status: "idle", outcome: "failed" });
      setAnnouncement(OUTCOME_MESSAGES.failed);
      return;
    }

    const artifact = serializeExportRecords(records, format, {
      networkName: network.name,
      generatedAt: new Date().toISOString(),
      addresses,
    });
    const rowCount = format === "json" ? records.length : csvRowCount(artifact.content);
    if (rowCount === 0) {
      setState({ status: "idle", outcome: "empty" });
      setAnnouncement(OUTCOME_MESSAGES.empty);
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
        rowCount,
        networkName: network.name,
        timeframe,
        format,
        caveats: caveatsOf(records, format),
        notIncluded: notIncludedByCore(),
      },
    });
    setAnnouncement(`Export finished. ${formatRowCount(rowCount)} rows saved to ${filename}.`);
  };

  const start = (request: ActivityExportRequest) => {
    const run = runRef.current;
    if (run.controller !== null) {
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
        setState({ status: "idle", outcome: "failed" });
        setAnnouncement(OUTCOME_MESSAGES.failed);
      })
      .finally(() => {
        run.controller = null;
      });
  };

  const cancel = () => {
    const { controller } = runRef.current;
    if (controller === null || controller.signal.aborted) {
      return;
    }
    controller.abort();
    setState({ status: "idle", outcome: "cancelled" });
    setAnnouncement(OUTCOME_MESSAGES.cancelled);
  };

  /** Back to the form after a finished export. */
  const reset = () => setState({ status: "idle" });

  return { state, announcement, isBusy, start, cancel, reset };
};

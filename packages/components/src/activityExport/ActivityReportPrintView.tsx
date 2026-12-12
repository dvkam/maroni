import { type ActivityReport } from "@maroni/core";
import { useEffect, useEffectEvent } from "react";
import { createPortal } from "react-dom";

import { ActivityReportDocument } from "./ActivityReportDocument";
import { PRINTING_CLASS, PRINT_ROOT_ID, PRINT_VIEW_CSS } from "./reportStyles";

/**
 * Puts the report in the page for printing, out of sight on screen, and calls `onReady` once
 * when it is laid out. While it is mounted, printing the page prints the report alone, under
 * `title` (which a browser offers as the name of a saved PDF). Unmounting takes the report, the
 * print styles and the title away again, so that printing the app later prints the app.
 *
 * The report is rendered into this document rather than a frame: the web app's content security
 * policy allows no frames, and a frame fed from a blob or data URL prints blank in some browsers.
 */
export const ActivityReportPrintView = ({
  report,
  title,
  onReady,
}: {
  report: ActivityReport;
  title: string;
  onReady: () => void;
}) => {
  const ready = useEffectEvent(onReady);

  useEffect(() => {
    const root = document.documentElement;
    const previousTitle = document.title;
    root.classList.add(PRINTING_CLASS);
    document.title = title;
    // The next frame, once the report is laid out. A remount (React's strict mode does one)
    // cancels the frame of the first mount, so `onReady` runs once.
    const frame = requestAnimationFrame(() => ready());
    return () => {
      cancelAnimationFrame(frame);
      root.classList.remove(PRINTING_CLASS);
      document.title = previousTitle;
    };
  }, [title]);

  return createPortal(
    <div id={PRINT_ROOT_ID} data-testid="activity-report-print-view">
      <style>{PRINT_VIEW_CSS}</style>
      <ActivityReportDocument report={report} />
    </div>,
    document.body
  );
};

import { type CSSProperties } from "react";

import { Box } from "../ui";

const VISUALLY_HIDDEN: CSSProperties = {
  position: "absolute",
  width: "1px",
  height: "1px",
  margin: "-1px",
  padding: 0,
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
  border: 0,
};

/**
 * Tells assistive technology how an export is going, politely. Render it for as long as the
 * dialog is open: a live region announces changes to its text, not the text it starts with.
 */
export const ActivityExportAnnouncer = ({ children }: { children: string }) => (
  <Box style={VISUALLY_HIDDEN} aria-live="polite" data-testid="export-announcer" role="status">
    {children}
  </Box>
);

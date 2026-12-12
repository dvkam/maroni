import { ActivityReportPrintView } from "@maroni/components";
import { useImplicitAccounts } from "@maroni/state";

import { ExportActivityModal } from "../../../src/components/ExportActivity/ExportActivityModal";
import { fixtureReport } from "../../activityReport";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

const REPORT_TITLE = "maroni-activity-report";

// The gallery's print spec prints the page itself; nothing is handed to a print dialog here.
const stayInPage = () => undefined;

// The export dialog while its printable report waits to be printed, as an export puts it in the
// page: out of sight on screen, and all there is when the page prints.
const Printing = ({ kind }: { kind: Parameters<typeof fixtureReport>[0] }) => {
  const [main] = useImplicitAccounts();
  if (main === undefined) {
    return null;
  }
  const report = fixtureReport(kind, { address: main.address.pkh, label: main.label });
  return (
    <>
      <ExportActivityModal accounts={[main]} />
      <ActivityReportPrintView onReady={stayInPage} report={report} title={REPORT_TITLE} />
    </>
  );
};

export default defineEntry({
  opens: "modal",
  cataloged: true,
  states: {
    statement: {
      texts: ["Export activity", "Main account"],
      setup: addFixtureWallet,
      render: () => <Printing kind="statement" />,
    },
    "long-statement": {
      texts: ["Export activity", "Main account"],
      setup: addFixtureWallet,
      render: () => <Printing kind="long" />,
    },
    "no-activity": {
      texts: ["Export activity", "Main account"],
      setup: addFixtureWallet,
      render: () => <Printing kind="empty" />,
    },
  },
});

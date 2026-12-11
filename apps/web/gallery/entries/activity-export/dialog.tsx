import { useImplicitAccounts } from "@maroni/state";

import { ExportActivityModal } from "../../../src/components/ExportActivity/ExportActivityModal";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The dialog as the Activity view opens it: for the selected account, or for every account.
const ExportDialog = ({ all }: { all: boolean }) => {
  const accounts = useImplicitAccounts();
  return <ExportActivityModal accounts={all ? accounts : accounts.slice(0, 1)} />;
};

export default defineEntry({
  opens: "modal",
  cataloged: true,
  states: {
    "one-account": {
      texts: ["Export activity", "Main account"],
      setup: addFixtureWallet,
      render: () => <ExportDialog all={false} />,
    },
    "all-accounts": {
      texts: ["Export activity", "Savings"],
      setup: addFixtureWallet,
      render: () => <ExportDialog all />,
    },
  },
});

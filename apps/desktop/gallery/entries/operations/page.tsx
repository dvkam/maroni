import { OperationsView } from "../../../src/views/operations/OperationsView";
import { defineEntry } from "../../entry";
import { addFirstAccount } from "../../fixtures";

// The operations page of a wallet whose one account has no operations yet: the page asks TzKT
// about every account at once, and the suite answers for the first account alone.
export default defineEntry({
  opens: "page",
  path: "/operations",
  cataloged: false,
  states: {
    "no-operations": {
      texts: ["Operations", "No operations to show"],
      setup: addFirstAccount,
      render: () => <OperationsView />,
    },
  },
});

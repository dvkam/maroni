import { SuccessStep } from "../../../src/components/SendFlow/SuccessStep";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The dialog every send flow ends with once the node has the operation.
export default defineEntry({
  opens: "modal",
  cataloged: false,
  states: {
    submitted: {
      texts: ["Operation Submitted", "See All Operations"],
      setup: addFixtureWallet,
      render: () => <SuccessStep hash="ooGalleryOperationHash" />,
    },
  },
});

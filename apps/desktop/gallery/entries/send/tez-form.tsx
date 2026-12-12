import { FormPage } from "../../../src/components/SendFlow/Tez/FormPage";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The tez form as the top bar's Send opens it, before anything is typed: Preview and Insert Into
// Batch wait for a recipient and an amount.
export default defineEntry({
  opens: "modal",
  cataloged: false,
  states: {
    empty: {
      texts: ["Preview", "Insert Into Batch"],
      setup: addFixtureWallet,
      render: () => <FormPage />,
    },
  },
});

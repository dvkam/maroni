import { ErrorPage } from "../../../src/components/ErrorPage";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The page the app shows in place of a screen that failed, with the actions it offers: no wallet
// in this browser, or a wallet whose accounts can save a backup and log out.
export default defineEntry({
  opens: "page",
  cataloged: false,
  states: {
    "no-wallet": {
      texts: ["Oops! Something went wrong!", "Report error"],
      render: () => <ErrorPage />,
    },
    "with-wallet": {
      texts: ["Oops! Something went wrong!", "Log out"],
      setup: addFixtureWallet,
      render: () => <ErrorPage />,
    },
  },
});

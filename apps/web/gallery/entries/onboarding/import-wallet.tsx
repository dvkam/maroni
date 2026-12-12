import { ImportWallet } from "../../../src/components/Onboarding/ImportWallet";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The import dialog of onboarding. Before a wallet exists it offers a backup file; once one
// does, a Ledger in its place. It opens with the seed phrase; a test picks the other methods.
export default defineEntry({
  opens: "modal",
  cataloged: false,
  states: {
    "no-wallet": {
      texts: ["Import wallet", "Seed phrase"],
      render: () => <ImportWallet />,
    },
    "with-wallet": {
      texts: ["Import wallet", "Seed phrase"],
      setup: addFixtureWallet,
      render: () => <ImportWallet />,
    },
  },
});

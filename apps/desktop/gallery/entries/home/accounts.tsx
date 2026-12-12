import { HomeView } from "../../../src/views/home/HomeView";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The accounts page of the fixture wallet: two accounts, neither with an NFT or a baker. The
// account drawer, its NFTs tab with the empty state and its Earn tab are opened by
// gallery/desktop/buttons.spec.ts in apps/web-e2e.
export default defineEntry({
  opens: "page",
  path: "/home",
  cataloged: false,
  states: {
    "two-accounts": {
      texts: ["Accounts", "Main account", "Savings"],
      setup: addFixtureWallet,
      render: () => <HomeView />,
    },
  },
});

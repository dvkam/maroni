import { networksActions } from "@maroni/state";

import { NetworkMenu } from "../../../src/components/Menu/NetworkMenu/NetworkMenu";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The network list of the menu drawer with a network the user added, which has a menu of its own.
const withCustomNetwork = async (fixture: GalleryFixture) => {
  await addFixtureWallet(fixture);
  fixture.store.dispatch(
    networksActions.upsertNetwork({
      name: "Local node",
      rpcUrl: "http://localhost:8732",
      tzktApiUrl: "http://localhost:5000",
    })
  );
};

export default defineEntry({
  opens: "drawer",
  cataloged: false,
  states: {
    "custom-network": {
      texts: ["Network", "Local node", "Network actions"],
      setup: withCustomNetwork,
      render: () => <NetworkMenu />,
    },
  },
});

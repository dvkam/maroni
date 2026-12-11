import { applyStoredDisplayPreferences } from "@maroni/components";

import { Menu } from "../../../src/components/Menu";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The menu drawer, with the Dark mode and Reduce motion switches.
const render = () => <Menu onWalletConnect={async () => {}} />;

export default defineEntry({
  opens: "drawer",
  cataloged: true,
  states: {
    default: {
      texts: ["Reduce motion", "Security"],
      setup: addFixtureWallet,
      render,
    },
    "reduce-motion-on": {
      texts: ["Reduce motion"],
      setup: async fixture => {
        await addFixtureWallet(fixture);
        // As the switch stores it (DisplayPreferences.ts in packages/components).
        localStorage.setItem("maroni-reduce-motion", "always");
        applyStoredDisplayPreferences(window);
      },
      render,
    },
  },
});

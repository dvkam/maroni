import { applyStoredDisplayPreferences } from "@maroni/components";
import { createAttemptLimiter, createKeyValueAttemptStorage } from "@maroni/crypto";

import { SettingsView } from "../../../src/views/settings/SettingsView";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// Records wrong passwords the way every password prompt does: with the app's attempt limiter, in
// the browser storage the Security section reads them from, at the page's time, which the
// gallery fixes.
const wrongPasswords = (count: number) => async (fixture: GalleryFixture) => {
  await addFixtureWallet(fixture);
  const limiter = createAttemptLimiter(createKeyValueAttemptStorage(localStorage));
  for (let attempt = 0; attempt < count; attempt++) {
    await limiter.recordResult(false, Date.now());
  }
};

// The settings page: General with the Reduce motion card, then Security (with Lock Maroni),
// Backup and Advanced.
export default defineEntry({
  opens: "page",
  path: "/settings",
  cataloged: true,
  states: {
    default: {
      texts: [
        "Settings",
        "Reduce motion",
        "No failed attempts",
        "Maroni locks after 15 minutes without use",
        "Sleep locks it too",
        "Lock Maroni locks it now",
        "Off-board Wallet deletes it from this computer",
        "The whole file is encrypted with that password",
        "Restoring it asks for that password",
        "Backup files from earlier versions are not encrypted as a whole",
        "Backup file passwords are not counted",
      ],
      setup: addFixtureWallet,
      render: () => <SettingsView />,
    },
    "reduce-motion-on": {
      texts: ["Reduce motion"],
      setup: async fixture => {
        await addFixtureWallet(fixture);
        // As the switch stores it (DisplayPreferences.ts in packages/components).
        localStorage.setItem("maroni-reduce-motion", "always");
        applyStoredDisplayPreferences(window);
      },
      render: () => <SettingsView />,
    },
    "running-wait": {
      texts: ["3 failed attempts in a row", "Maroni checks passwords again in", "1:00"],
      setup: wrongPasswords(3),
      render: () => <SettingsView />,
    },
  },
});

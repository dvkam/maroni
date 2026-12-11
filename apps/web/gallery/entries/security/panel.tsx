import { createAttemptLimiter, createKeyValueAttemptStorage } from "@maroni/crypto";

import { SecurityMenu } from "../../../src/components/Menu/SecurityMenu/SecurityMenu";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// Records wrong passwords the way every password prompt does: with the app's attempt limiter, in
// the browser storage the panel reads them from, at the page's time, which the gallery fixes.
const wrongPasswords = (count: number) => async (fixture: GalleryFixture) => {
  await addFixtureWallet(fixture);
  const limiter = createAttemptLimiter(createKeyValueAttemptStorage(localStorage));
  for (let attempt = 0; attempt < count; attempt++) {
    await limiter.recordResult(false, Date.now());
  }
};

export default defineEntry({
  opens: "drawer",
  cataloged: true,
  states: {
    "no-wrong-passwords": {
      texts: ["Security", "No failed attempts"],
      setup: addFixtureWallet,
      render: () => <SecurityMenu />,
    },
    "two-wrong-passwords": {
      texts: ["2 failed attempts in a row", "The next wrong password starts a wait of 1 minute."],
      setup: wrongPasswords(2),
      render: () => <SecurityMenu />,
    },
    "running-wait": {
      texts: ["3 failed attempts in a row", "Maroni checks passwords again in", "1:00"],
      setup: wrongPasswords(3),
      render: () => <SecurityMenu />,
    },
  },
});

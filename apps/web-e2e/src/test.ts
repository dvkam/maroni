import { test as base } from "@playwright/test";

import { mainnetResponders } from "./mainnet";
import { NetworkGuard } from "./network";
import { APP_ORIGIN } from "./origin";

export { expect } from "@playwright/test";

/**
 * Playwright's `test` with the network guard switched on for every test, for the app served at
 * `appOrigin`: it is an automatic fixture, so no test can forget it. After the test it attaches
 * the requests the suite answered and fails the test if anything else was requested or a page
 * threw an uncaught error.
 */
export const guardedTest = (appOrigin: string) =>
  base.extend<{ network: NetworkGuard }>({
    network: [
      async ({ context }, use, testInfo) => {
        const guard = new NetworkGuard(appOrigin, mainnetResponders());
        await guard.install(context);
        await use(guard);
        await testInfo.attach("network.json", {
          body: JSON.stringify({ answered: guard.answered(), refused: guard.refused() }, null, 2),
          contentType: "application/json",
        });
        guard.verify();
      },
      { auto: true },
    ],
  });

export const test = guardedTest(APP_ORIGIN);

import { expectWalletStored, importSeedPhrase } from "../../src/app";
import { APP_ORIGIN } from "../../src/origin";
import { STORED_WALLET_STATE } from "../../src/storedWallet";
import { expect, test } from "../../src/test";

// The specs in this directory start from a browser that already holds the wallet, so only this
// setup imports it through the UI.
test("imports the wallet once for the specs that start with it stored", async ({
  context,
  page,
}) => {
  await importSeedPhrase(page);
  await expectWalletStored(page);

  // Cookies and localStorage, the default of this Playwright version; IndexedDB, OPFS and
  // passkeys only on request, and sessionStorage never. The wallet lives in localStorage. The
  // IndexedDB query cache is left out: a locked wallet does not read it, and an unlocked one
  // fetches what it shows again.
  const state = await context.storageState({ path: STORED_WALLET_STATE });
  expect(state.origins.map(({ origin }) => origin)).toEqual([APP_ORIGIN]);
});

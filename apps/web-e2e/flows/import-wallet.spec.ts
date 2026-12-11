import { formatPkh } from "@maroni/tezos";

import { importSeedPhrase, signedInLayout } from "../src/app";
import { expectFullyCataloged } from "../src/maroniApi";
import { expect, test } from "../src/test";
import { FIRST_ACCOUNT } from "../src/wallet";

test("imports a wallet from a seed phrase on a fresh browser", async ({ page, network }) => {
  await importSeedPhrase(page, { checkCatalog: true });

  const layout = signedInLayout(page);
  // The account the seed phrase derives: the address on the account card, shortened as the app
  // shortens it. The suite answers TzKT only for this address, so another one fails the test.
  await expect(layout.getByRole("button", { name: "Copy Address" })).toHaveText(
    formatPkh(FIRST_ACCOUNT)
  );
  // Its balance from the answered TzKT account row (1,234,567,891 mutez), and its value at the
  // answered quote of $0.50 per tez: $617.2839455, which the app rounds up to the cent.
  await expect(layout.getByTestId("tez-balance")).toHaveText("1,234.567891 XTZ");
  await expect(layout.getByTestId("usd-balance")).toHaveText("$617.29");
  expect(network.answered().map(({ fixture }) => fixture)).toEqual(
    expect.arrayContaining(["tzkt: first account balance", "tzkt: tez price in USD"])
  );
  await expectFullyCataloged(page, "signed-in tokens");
});

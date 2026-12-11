import { type Page } from "@playwright/test";

import { sendForm, signedInLayout, unlock } from "../../src/app";
import { MAINNET_TZKT_HOST } from "../../src/mainnet";
import { expectFullyCataloged } from "../../src/maroniApi";
import { type Responder, json } from "../../src/network";
import { expect, test } from "../../src/test";
import { FIRST_ACCOUNT } from "../../src/wallet";

// youves uUSD, which the first account holds 2.5 of: the fields of a TzKT token balance that the
// app reads (fromRawTokenBalance in packages/core/src/TokenBalance.ts).
const USD_CONTRACT = "KT1XRPEPXbZK25r3Htzp2o1x7xdMMmfocKNW";
const usdBalance = {
  id: 1,
  account: { address: FIRST_ACCOUNT },
  token: {
    id: 2,
    contract: { address: USD_CONTRACT },
    tokenId: "0",
    standard: "fa2",
    totalSupply: "1000000000000000",
    metadata: { name: "youves uUSD", symbol: "uUSD", decimals: "12" },
  },
  balance: "2500000000000",
  lastLevel: 10_000_000,
};

// The token balances of the first account (packages/data-polling, usePollTokenBalances).
const tzktFirstAccountTokens: Responder = url =>
  url.pathname === "/v1/tokens/balances" && url.searchParams.get("account.in") === FIRST_ACCOUNT
    ? json("tzkt: uUSD of the first account", [usdBalance], { "Tzkt-Level": "11000000" })
    : undefined;

// The token lists and the search draw each token's avatar from TzKT.
const tzktAvatars: Responder = url =>
  url.pathname === `/v1/avatars/${USD_CONTRACT}`
    ? {
        fixture: "tzkt: uUSD avatar",
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>',
        contentType: "image/svg+xml",
      }
    : undefined;

const searchDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Search tokens and NFTs", exact: true });

const searchField = (page: Page) =>
  searchDialog(page).getByRole("combobox", { name: "Search tokens and NFTs", exact: true });

test("the asset search finds a token as it is typed and opens its send form", async ({
  page,
  network,
}) => {
  network.answer(MAINNET_TZKT_HOST, tzktFirstAccountTokens);
  network.answer("services.tzkt.io", tzktAvatars);
  await page.goto("/");
  await unlock(page);
  await expect(signedInLayout(page).getByTestId("token-card")).toHaveCount(1);
  await expectFullyCataloged(page, "tokens");

  // The button of the tokens screen opens it, with the focus in the field.
  await page.getByRole("button", { name: "Search tokens and NFTs", exact: true }).click();
  await expect(searchField(page)).toBeFocused();
  await expect(searchDialog(page).getByRole("option")).toHaveText([/^uUSDyouves uUSD/]);
  await expectFullyCataloged(page, "asset search");
  await page.keyboard.press("Escape");
  await expect(searchDialog(page)).toBeHidden();

  // So does Ctrl+K, from anywhere in the wallet.
  await page.keyboard.press("Control+k");
  await expect(searchField(page)).toBeFocused();
  await page.keyboard.type("orange");
  await expect(searchDialog(page).getByText("Nothing found for “orange”.")).toBeVisible();
  await searchField(page).fill("");
  await page.keyboard.type("uusd");
  await expect(searchDialog(page).getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");

  await expect(searchDialog(page)).toBeHidden();
  await expect(sendForm(page)).toBeVisible();
  await expect(sendForm(page).getByTestId("token-symbol")).toHaveText("uUSD");
});

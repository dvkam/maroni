import { type Page } from "@playwright/test";

import { openState, record, screenshot } from "../capture";
import { expect, test } from "../test";
import { MAINNET_RPC_HOST, MAINNET_TZKT_HOST, tzktFirstAccountRevealed } from "../../src/mainnet";
import { nodePreparingTransfers } from "../../src/mainnetNode";

const CART = "batch/cart";

const cart = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Batch", exact: true }) });
const rows = (page: Page) => cart(page).getByTestId("batch-row-description");

test("a cart row moves up with the keyboard and keeps the focus", async ({
  page,
  browser,
  galleryApp,
  gallerySize,
}, testInfo) => {
  const shot = { entry: CART, state: "one-account", theme: "light", size: gallerySize } as const;
  const moveSecondUp = async (on: Page) => {
    await openState(on, galleryApp, shot, ["2 operations"]);
    const before = await rows(on).allTextContents();
    await cart(on).getByRole("button", { name: "Move operation 2 up", exact: true }).focus();
    await on.keyboard.press("Enter");
    await expect(rows(on)).toHaveText([before[1] ?? "", before[0] ?? ""]);
    await expect(
      cart(on).getByRole("button", { name: "Move operation 1 down", exact: true })
    ).toBeFocused();
  };

  await moveSecondUp(page);
  await screenshot(page, { ...shot, state: "moved-with-the-keyboard" });
  await record(
    browser,
    testInfo,
    galleryApp,
    { ...shot, state: "move-with-the-keyboard" },
    moveSecondUp
  );
});

test("Check marks the operation the node refuses, and says the batch would go through once it accepts", async ({
  page,
  network,
  galleryApp,
  gallerySize,
}) => {
  const shot = { entry: CART, state: "one-account", theme: "light", size: gallerySize } as const;
  // The node refuses every transfer for the balance it knows; the app then asks TzKT whether
  // the account has revealed its key.
  network.answer(MAINNET_TZKT_HOST, tzktFirstAccountRevealed);
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers("balance too low"));
  await openState(page, galleryApp, shot, ["2 operations"]);
  await cart(page).getByRole("button", { name: "Check", exact: true }).click();
  await expect(cart(page).getByText("Operation 1 would fail")).toBeVisible();
  await expect(cart(page).getByTestId("batch-row").first()).toHaveAttribute("data-failing", "");
  await expect(cart(page).getByText("Would fail", { exact: true })).toBeVisible();
  await screenshot(page, { ...shot, state: "check-failed" });

  // Answered before the earlier answers: the node now accepts both transfers.
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers("applied"));
  await openState(page, galleryApp, shot, ["2 operations"]);
  await cart(page).getByRole("button", { name: "Check", exact: true }).click();
  await expect(cart(page).getByText("The batch would go through")).toBeVisible();
  await expect(cart(page).getByText(/^Total fee: /)).toBeVisible();
  await screenshot(page, { ...shot, state: "check-passed" });
});

test("the cart drawer slides in, and with Reduce motion on it fades in place", async ({
  browser,
  galleryApp,
  gallerySize,
}, testInfo) => {
  for (const reduceMotion of [false, true]) {
    const shot = {
      entry: "batch/header",
      state: "open-the-cart",
      theme: "dark",
      size: gallerySize,
      reduceMotion,
    } as const;
    await record(browser, testInfo, galleryApp, shot, async page => {
      await openState(page, galleryApp, { ...shot, state: "two-queued" }, ["Batch, 2 operations"]);
      await page.getByRole("button", { name: "Batch, 2 operations", exact: true }).click();
      await expect(cart(page)).toBeVisible();
      await expect(rows(page)).toHaveCount(2);
      // The rest of the movement, for the recording.
      await page.waitForTimeout(800);
    });
  }
});

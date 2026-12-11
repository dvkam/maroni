import { type Locator } from "@playwright/test";

import {
  expectWalletRemoved,
  expectWalletStored,
  importSeedPhrase,
  signedInLayout,
  welcomeHeading,
} from "../src/app";
import { expectFullyCataloged } from "../src/maroniApi";
import { expect, test } from "../src/test";

const hasFocusWithin = async (locator: Locator) =>
  locator.evaluate(element => element.contains(document.activeElement));

test("Sign Out in the menu removes the wallet", async ({ page }) => {
  await importSeedPhrase(page);
  await expectWalletStored(page);

  await signedInLayout(page).getByRole("button", { name: "Open menu" }).click();
  const signOut = page.getByRole("button", { name: "Sign Out", exact: true });
  const menu = page.getByRole("dialog").filter({ has: signOut });
  await expect(signOut).toBeVisible();
  await expectFullyCataloged(page, "menu");
  await signOut.click();

  // The confirmation opens over the menu, which stays open behind it, out of reach until the
  // confirmation closes. The security tips shown after the import were a modal too, so this also
  // covers a dialog opened from the menu after an earlier one has closed.
  const confirmation = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Log out" }) });
  await expect(confirmation).toBeVisible();
  await expect(menu).toBeHidden();
  await expect.poll(async () => hasFocusWithin(confirmation)).toBe(true);

  // Escape closes the confirmation and leaves the menu open, with focus back on Sign Out.
  await page.keyboard.press("Escape");
  await expect(confirmation).toBeHidden();
  await expect(signOut).toBeFocused();

  await signOut.click();
  await expect(confirmation).toBeVisible();
  await expectFullyCataloged(page, "log out confirmation");
  // Clicking checks that the button itself receives the click at its position: nothing covers it.
  await confirmation.getByRole("button", { name: "Log out", exact: true }).click();

  await expect(welcomeHeading(page)).toBeVisible();
  await expectWalletRemoved(page);
});

test("Forgot password on the lock screen resets the wallet", async ({ context, page }) => {
  await importSeedPhrase(page);
  await expectWalletStored(page);

  // The unlocked session lives in the tab's sessionStorage, so the same browser opened in a new
  // tab shows the lock screen.
  await page.close();
  const lockScreen = await context.newPage();
  await lockScreen.goto("/");
  await expect(lockScreen.getByRole("heading", { name: "Welcome back!" })).toBeVisible();
  await expect(lockScreen.getByLabel("Password", { exact: true })).toBeVisible();
  await expectFullyCataloged(lockScreen, "lock");

  await lockScreen.getByRole("button", { name: "Forgot password? Reset wallet" }).click();
  await expect(lockScreen.getByText("Reset wallet on this browser?")).toBeVisible();
  await expectFullyCataloged(lockScreen, "reset confirmation");
  await lockScreen.getByRole("button", { name: "Reset wallet", exact: true }).click();

  await expect(welcomeHeading(lockScreen)).toBeVisible();
  await expectWalletRemoved(lockScreen);
});

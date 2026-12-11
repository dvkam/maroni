import {
  expectWalletRemoved,
  expectWalletStored,
  importSeedPhrase,
  signedInLayout,
  welcomeHeading,
} from "../src/app";
import { expectFullyCataloged } from "../src/maroniApi";
import { expect, test } from "../src/test";

test("Sign Out in the menu removes the wallet", async ({ page }) => {
  await importSeedPhrase(page);
  await expectWalletStored(page);

  await signedInLayout(page).getByRole("button", { name: "Open menu" }).click();
  const signOut = page.getByRole("button", { name: "Sign Out", exact: true });
  await expect(signOut).toBeVisible();
  await expectFullyCataloged(page, "menu");
  await signOut.click();

  // The confirmation opens underneath the menu. Its modal container was created for the security
  // tips, before the menu opened: the menu's container comes later in the page, so it stays on
  // top, and the menu marked the older container aria-hidden. Opening the confirmation then hides
  // the menu too, so its close button is only found with `includeHidden`. A person closes the
  // menu first and then confirms.
  const menu = page
    .getByRole("dialog", { includeHidden: true })
    .filter({ has: page.getByRole("button", { name: "Sign Out", includeHidden: true }) });
  await menu.getByRole("button", { name: "Close", includeHidden: true }).click();

  const confirmation = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Log out" }) });
  await expect(confirmation).toBeVisible();
  await expectFullyCataloged(page, "log out confirmation");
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

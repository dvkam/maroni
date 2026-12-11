import { type Page } from "@playwright/test";

import {
  lockScreenHeading,
  signedInLayout,
  submitPassword,
  unlock,
  unlockError,
} from "../../src/app";
import { expectFullyCataloged } from "../../src/maroniApi";
import { expect, test } from "../../src/test";
import { PASSWORD } from "../../src/wallet";

const WRONG_PASSWORD = `${PASSWORD}?`;

// The messages of packages/crypto (decryptionError.ts and vault/attemptLimiter.ts).
const INVALID_PASSWORD = "Error decrypting data: Invalid password";
const TOO_MANY_ATTEMPTS =
  "Too many unsuccessful attempts. Please wait a few minutes before trying again.";

const submitWrongPassword = async (page: Page) => {
  await submitPassword(page, WRONG_PASSWORD);
  await expect(unlockError(page)).toHaveText(INVALID_PASSWORD);
};

const pageTime = async (page: Page) => page.evaluate(() => Date.now());

// Every test starts from its own browser context, so the count of wrong passwords that one test
// leaves in localStorage never reaches another.

test("a wrong password shows an error and does not unlock", async ({ page }) => {
  await page.goto("/");
  await submitWrongPassword(page);

  await expect(lockScreenHeading(page)).toBeVisible();
  await expect(signedInLayout(page)).toBeHidden();
  await expectFullyCataloged(page, "lock with a wrong password");
});

test("three wrong passwords make the lock screen wait, also across a reload", async ({ page }) => {
  // The limiter reads the time from Date.now when it records a wrong password and when it checks
  // a submission, and sets no timer (packages/crypto/src/vault/attemptLimiter.ts). The clock is
  // installed before the page loads and keeps running, so the app's timers run as usual; the
  // test only moves Date.now forward with setSystemTime, which fires no timers.
  await page.clock.install();
  await page.goto("/");

  await submitWrongPassword(page);
  await submitWrongPassword(page);
  // The third wrong password sets a wait of one minute from the moment it is counted.
  const lockStartsAfter = await pageTime(page);
  await submitWrongPassword(page);
  const lockStartsBefore = await pageTime(page);

  // The wait shows only when the next password is submitted, and it says "a few minutes": the
  // lock screen does not tell that this wait is one minute, nor when it ends.
  await submitPassword(page, PASSWORD);
  await expect(unlockError(page)).toHaveText(TOO_MANY_ATTEMPTS);
  await expect(lockScreenHeading(page)).toBeVisible();

  // The wait is stored with the browser, so a reload does not end it.
  await page.reload();
  await submitPassword(page, PASSWORD);
  await expect(unlockError(page)).toHaveText(TOO_MANY_ATTEMPTS);

  // Shortly before the minute is over the right password is still refused.
  await page.clock.setSystemTime(lockStartsAfter + 50_000);
  await submitPassword(page, PASSWORD);
  await expect(unlockError(page)).toHaveText(TOO_MANY_ATTEMPTS);

  await page.clock.setSystemTime(lockStartsBefore + 60_000);
  await unlock(page);
});

test("an unlock clears the count of wrong passwords", async ({ context, page }) => {
  await page.goto("/");
  await submitWrongPassword(page);
  await submitWrongPassword(page);
  await unlock(page);

  // Had the two wrong passwords before the unlock still counted, this one would be the third
  // and the right password after it would be refused.
  const lockScreen = await context.newPage();
  await lockScreen.goto("/");
  await submitWrongPassword(lockScreen);
  await unlock(lockScreen);
});

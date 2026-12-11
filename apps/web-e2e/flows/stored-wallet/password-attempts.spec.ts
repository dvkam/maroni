import { type Page } from "@playwright/test";

import {
  lockScreenHeading,
  notifications,
  signedInLayout,
  submitPassword,
  unlock,
  unlockError,
} from "../../src/app";
import { expectFullyCataloged } from "../../src/maroniApi";
import { expect, test } from "../../src/test";
import { PASSWORD } from "../../src/wallet";

const WRONG_PASSWORD = `${PASSWORD}?`;

// The messages of packages/crypto/src/vault/attemptLimiter.ts.
const SAYS_WRONG = "Wrong password.";
const SAYS_WRONG_AND_WAIT = "Wrong password. Too many attempts. Try again in 1 minute.";
const saysRefused = (left: string) =>
  `Too many attempts. Try again in ${left}. The password was not checked.`;

const submitWrongPassword = async (page: Page) => {
  await submitPassword(page, WRONG_PASSWORD);
  await expect(unlockError(page)).toHaveText(SAYS_WRONG);
};

const pageTime = async (page: Page) => page.evaluate(() => Date.now());

// Every test starts from its own browser context, so the count of wrong passwords that one test
// leaves in localStorage never reaches another.

test("a wrong password shows an error and does not unlock", async ({ page }) => {
  await page.goto("/");
  await submitWrongPassword(page);

  // Said once, as the description of the field it is about, and not as a notification.
  const field = page.getByLabel("Password", { exact: true });
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(SAYS_WRONG);
  await expect(notifications(page)).not.toContainText(SAYS_WRONG);
  await expect(lockScreenHeading(page)).toBeVisible();
  await expect(signedInLayout(page)).toBeHidden();
  await expectFullyCataloged(page, "lock with a wrong password");
});

test("three wrong passwords make the lock screen wait, also across a reload", async ({ page }) => {
  // The limiter reads the time from Date.now when it records a wrong password and when it checks
  // a submission, and sets no timer (packages/crypto/src/vault/attemptLimiter.ts). The clock is
  // installed before the page loads and keeps running, so the app's timers run as usual. The
  // test only sets what Date.now returns, with setFixedTime and setSystemTime, which fire no
  // timers; a fixed time lets the test know the exact moment the wait starts and how much of it
  // is left, and it is kept across a reload.
  await page.clock.install();
  await page.goto("/");

  await submitWrongPassword(page);
  await submitWrongPassword(page);

  // The third wrong password says so, and that it starts a wait of one minute.
  const waitStarts = await pageTime(page);
  await page.clock.setFixedTime(waitStarts);
  await submitPassword(page, WRONG_PASSWORD);
  await expect(unlockError(page)).toHaveText(SAYS_WRONG_AND_WAIT);

  // The right password during the wait is refused unchecked, with the time left.
  await page.clock.setFixedTime(waitStarts + 20_000);
  await submitPassword(page, PASSWORD);
  await expect(unlockError(page)).toHaveText(saysRefused("40 seconds"));
  await expect(lockScreenHeading(page)).toBeVisible();

  // The wait is stored with the browser, so a reload does not end it.
  await page.reload();
  await page.clock.setFixedTime(waitStarts + 59_000);
  await submitPassword(page, PASSWORD);
  await expect(unlockError(page)).toHaveText(saysRefused("1 second"));
  await expect(lockScreenHeading(page)).toBeVisible();

  // Once the minute is over the right password unlocks, with the clock running again.
  await page.clock.setSystemTime(waitStarts + 60_000);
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

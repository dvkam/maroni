import { type Page } from "@playwright/test";

import { GALLERY_TIME, openState, record, screenshot } from "../capture";
import { expect, test } from "../test";

const SHOT = { entry: "security/panel", state: "running-wait", theme: "light" } as const;

const countdown = (page: Page) => page.getByRole("timer");

// What the panel says about locking (apps/web/src/utils/securityFacts.ts).
for (const theme of ["light", "dark"] as const) {
  test(`the panel says that Maroni locks after 15 minutes without use, in every tab, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot = { entry: "security/panel", state: "no-wrong-passwords", theme } as const;
    await openState(page, galleryApp, shot, ["Maroni locks after 15 minutes without use"]);

    const locking = page.getByRole("region", { name: "When the wallet locks" });
    await expect(locking).toContainText(
      "Clicking, tapping, typing or scrolling in any unlocked Maroni tab counts as use and keeps all of them open. A dApp request, a page left open or moving the pointer doesn't. After 15 minutes without use, every tab goes back to the lock screen, also tabs in the background."
    );
    await expect(locking).toContainText(
      "A browser that reopens closed tabs can bring a session back if Maroni was used in the last 15 minutes."
    );
    await expect(locking).toContainText("Lock Maroni locks every tab now");
    await expect(locking).toContainText(
      "It also deletes the cached balances and history. Every tab opens at the lock screen."
    );
    await expect(locking).not.toContainText("30 minutes");
    await expect(
      page.getByRole("region", { name: "How your wallet is stored in this browser" })
    ).toContainText("and so do the count of wrong passwords and the time Maroni was last used.");

    await locking.scrollIntoViewIfNeeded();
    await screenshot(page, { ...shot, state: "locking-group", size: gallerySize });
  });
}

test("the wait after three wrong passwords counts down with the clock", async ({
  page,
  browser,
  galleryApp,
  gallerySize,
}, testInfo) => {
  const shot = { ...SHOT, size: gallerySize };
  await openState(page, galleryApp, shot, ["3 failed attempts in a row"]);
  await expect(countdown(page)).toHaveText("1:00");

  // The panel reads the time once a second; moving the page's clock moves the countdown.
  await page.clock.setFixedTime(GALLERY_TIME + 18_000);
  await expect(countdown(page)).toHaveText("0:42");
  await screenshot(page, { ...shot, state: "running-wait-at-0-42" });

  // Once the minute is over, the count stays and the next wait is said instead.
  await page.clock.setFixedTime(GALLERY_TIME + 60_000);
  await expect(countdown(page)).toHaveCount(0);
  await expect(page.getByText("3 failed attempts in a row")).toBeVisible();

  await record(browser, testInfo, galleryApp, { ...shot, state: "countdown" }, async on => {
    await openState(on, galleryApp, shot, ["3 failed attempts in a row"]);
    await on.getByRole("timer").scrollIntoViewIfNeeded();
    for (let second = 1; second <= 6; second++) {
      await on.clock.setFixedTime(GALLERY_TIME + second * 1000);
      await expect(on.getByRole("timer")).toHaveText(`0:${String(60 - second).padStart(2, "0")}`);
    }
  });
});

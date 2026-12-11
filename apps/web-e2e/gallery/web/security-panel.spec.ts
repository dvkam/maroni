import { type Page } from "@playwright/test";

import { GALLERY_TIME, openState, record, screenshot } from "../capture";
import { expect, test } from "../test";

const SHOT = { entry: "security/panel", state: "running-wait", theme: "light" } as const;

const countdown = (page: Page) => page.getByRole("timer");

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

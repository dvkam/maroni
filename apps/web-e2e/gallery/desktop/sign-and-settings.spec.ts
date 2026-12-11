import { type Page } from "@playwright/test";

import { GALLERY_TIME, openState, record, screenshot } from "../capture";
import { expect, test } from "../test";

// The fixture wallet's password (apps/desktop/gallery/fixtures.ts).
const PASSWORD = "123123123";

const signButton = (page: Page) => page.getByRole("button", { name: "Sign", exact: true });
const gate = (page: Page) =>
  page.getByRole("checkbox", { name: "I verified the risk and want to sign" });

test("Sign stays disabled until the risk of an operation offered as a message is acknowledged", async ({
  page,
  browser,
  galleryApp,
  gallerySize,
}, testInfo) => {
  const shot = {
    entry: "signing-checks/sign-payload",
    state: "gated",
    theme: "desktop",
    size: gallerySize,
  } as const;
  const tickTheGate = async (on: Page) => {
    await openState(on, galleryApp, shot, ["Signing this is not recommended"]);
    await on.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await expect(signButton(on)).toBeDisabled();
    await gate(on).click();
    await expect(signButton(on)).toBeEnabled();
  };

  await tickTheGate(page);
  await screenshot(page, { ...shot, state: "gated-acknowledged" });
  await gate(page).click();
  await expect(signButton(page)).toBeDisabled();

  await record(browser, testInfo, galleryApp, { ...shot, state: "tick-the-gate" }, tickTheGate);
});

test("the wait after three wrong passwords counts down with the clock in Settings", async ({
  page,
  browser,
  galleryApp,
  gallerySize,
}, testInfo) => {
  const shot = {
    entry: "settings/view",
    state: "running-wait",
    theme: "desktop",
    size: gallerySize,
  } as const;
  await openState(page, galleryApp, shot, ["3 failed attempts in a row"]);
  const countdown = page.getByRole("timer");
  await expect(countdown).toHaveText("1:00");

  await page.clock.setFixedTime(GALLERY_TIME + 18_000);
  await expect(countdown).toHaveText("0:42");
  await countdown.scrollIntoViewIfNeeded();
  await screenshot(page, { ...shot, state: "running-wait-at-0-42" });

  await record(browser, testInfo, galleryApp, { ...shot, state: "countdown" }, async on => {
    await openState(on, galleryApp, shot, ["3 failed attempts in a row"]);
    await on.getByRole("timer").scrollIntoViewIfNeeded();
    for (let second = 1; second <= 6; second++) {
      await on.clock.setFixedTime(GALLERY_TIME + second * 1000);
      await expect(on.getByRole("timer")).toHaveText(`0:${String(60 - second).padStart(2, "0")}`);
    }
  });
});

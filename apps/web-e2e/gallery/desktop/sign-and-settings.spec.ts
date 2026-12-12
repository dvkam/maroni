import { type Locator, type Page } from "@playwright/test";

import { GALLERY_TIME, openState, record, screenshot } from "../capture";
import { expectPayloadReadable, resolvedColor } from "../layout";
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

// The sign button of every sign page is the desktop's primary button when it can be pressed,
// like Submit Batch on the batch page, and the disabled button of the theme when it cannot.
const expectSignButtonStates = async (page: Page, dialog: Locator, name: string) => {
  const sign = dialog.getByRole("button", { name, exact: true });
  const password = dialog.getByLabel("Password", { exact: true });
  // Away from every button, so that none shows its hover colour.
  await page.mouse.move(0, 0);

  await password.clear();
  await expect(sign).toBeDisabled();
  await expect(sign).toHaveCSS(
    "background-color",
    await resolvedColor(page, "var(--maroni-color-gray-500)")
  );
  await expect(sign).toHaveCSS("color", await resolvedColor(page, "var(--maroni-color-gray-450)"));

  await password.fill(PASSWORD);
  await expect(sign).toBeEnabled();
  await expect(sign).toHaveCSS(
    "background-color",
    await resolvedColor(page, "var(--maroni-color-blue)")
  );
  await expect(sign).toHaveCSS("color", await resolvedColor(page, "var(--maroni-color-black)"));
};

test("the sign button is the primary action when it can be pressed, and plainly inactive when not", async ({
  page,
  galleryApp,
}) => {
  await openState(
    page,
    galleryApp,
    { entry: "signing-checks/sign-payload", state: "clear", theme: "desktop" },
    ["No problems found"]
  );
  await expectSignButtonStates(page, page.getByRole("dialog"), "Sign");

  await openState(
    page,
    galleryApp,
    { entry: "signing-checks/operation", state: "clear", theme: "desktop" },
    ["No problems found"]
  );
  const operationDialog = page.getByRole("dialog");
  await expectSignButtonStates(
    page,
    operationDialog,
    (await operationDialog.getByRole("button").last().textContent()) ?? ""
  );

  await openState(
    page,
    galleryApp,
    { entry: "batch/page", state: "three-transfers", theme: "desktop" },
    ["3 operations"]
  );
  const submitBatch = page.getByRole("button", { name: "Submit Batch", exact: true });
  await expect(submitBatch).toHaveCSS(
    "background-color",
    await resolvedColor(page, "var(--maroni-color-blue)")
  );
  await submitBatch.click();
  await expectSignButtonStates(page, page.getByRole("dialog"), "Submit Batch");
});

test("the payload wraps in its box, and a payload taller than the box scrolls and says so", async ({
  page,
  galleryApp,
}) => {
  for (const { state, text, scrolls } of [
    { state: "gated", text: "Signing this is not recommended", scrolls: false },
    { state: "clear", text: "No problems found", scrolls: false },
    { state: "gated-long", text: "Signing this is not recommended", scrolls: true },
  ]) {
    await openState(
      page,
      galleryApp,
      { entry: "signing-checks/sign-payload", state, theme: "desktop" },
      [text]
    );
    await expectPayloadReadable(page.getByRole("dialog"), { scrolls });
  }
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

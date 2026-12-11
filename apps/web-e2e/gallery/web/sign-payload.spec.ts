import { type Page } from "@playwright/test";

import { openState, record, screenshot } from "../capture";
import { expectPayloadReadable } from "../layout";
import { expect, test } from "../test";

const ENTRY = "signing-checks/sign-payload";
// The fixture wallet's password (apps/web/gallery/fixtures.ts) and one that is not.
const PASSWORD = "123123123";
const WRONG_PASSWORD = "not the password";

const signButton = (page: Page) => page.getByRole("button", { name: "Sign", exact: true });
const gate = (page: Page) =>
  page.getByRole("checkbox", { name: "I verified the risk and want to sign" });
const passwordField = (page: Page) => page.getByLabel("Password", { exact: true });

test("Sign stays disabled until the risk of an operation offered as a message is acknowledged", async ({
  page,
  browser,
  galleryApp,
  gallerySize,
}, testInfo) => {
  const shot = { entry: ENTRY, state: "gated", theme: "light", size: gallerySize } as const;
  const tickTheGate = async (on: Page) => {
    await openState(on, galleryApp, shot, ["Signing this is not recommended"]);
    await passwordField(on).fill(PASSWORD);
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

test("the payload wraps in its box, and a payload taller than the box scrolls and says so", async ({
  page,
  galleryApp,
}) => {
  for (const { state, text, scrolls } of [
    { state: "gated", text: "Signing this is not recommended", scrolls: false },
    { state: "gated-verified-site", text: "I verified the risk and want to sign", scrolls: false },
    { state: "gated-long", text: "Signing this is not recommended", scrolls: true },
  ]) {
    await openState(page, galleryApp, { entry: ENTRY, state, theme: "light" }, [text]);
    await expectPayloadReadable(page.getByRole("dialog"), { scrolls });
  }
});

test("a wrong password is said at the field, and the third one starts a wait", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = { entry: ENTRY, state: "clear", theme: "dark", size: gallerySize } as const;
  await openState(page, galleryApp, shot, ["No problems found"]);

  const submitWrongPassword = async () => {
    await passwordField(page).fill(WRONG_PASSWORD);
    await signButton(page).click();
  };

  await submitWrongPassword();
  await expect(passwordField(page)).toHaveAccessibleDescription("Wrong password.");
  await screenshot(page, { ...shot, state: "wrong-password" });

  await submitWrongPassword();
  await expect(passwordField(page)).toHaveAccessibleDescription("Wrong password.");
  await submitWrongPassword();
  await expect(passwordField(page)).toHaveAccessibleDescription(
    "Wrong password. Too many attempts. Try again in 1 minute."
  );
  await screenshot(page, { ...shot, state: "password-wait" });
});

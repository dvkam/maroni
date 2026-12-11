import { type Page } from "@playwright/test";

import { openState, screenshot } from "../capture";
import { expect, test } from "../test";

const THEMES = ["light", "dark"] as const;

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("the Security menu turns passkey unlock on in a step that asks for the password first", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  for (const theme of THEMES) {
    const shot = {
      entry: "security/panel",
      state: "passkey-unlock-off",
      theme,
      size: gallerySize,
    } as const;
    await openState(page, galleryApp, shot, ["Turn on passkey unlock"]);

    await button(page, "Turn on passkey unlock").click();

    const step = page.getByRole("form", { name: "Turn on passkey unlock" });
    await expect(step.getByLabel("Password", { exact: true })).toBeEditable();
    // Nothing to continue with until the password is typed.
    await expect(step.getByRole("button", { name: "Continue", exact: true })).toBeDisabled();
    await step.scrollIntoViewIfNeeded();
    await screenshot(page, { ...shot, state: "passkey-unlock-turn-on-step" });
  }
});

// The gallery runs on 127.0.0.1, where WebAuthn refuses every request: the prompt fails at once,
// as one does when the passkey was deleted from the passkey manager.
test("after a passkey prompt that did not unlock, the lock screen offers the password and a way out", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  for (const theme of THEMES) {
    const shot = {
      entry: "lock-screen/session-login",
      state: "passkey-unlock",
      theme,
      size: gallerySize,
    } as const;
    await openState(page, galleryApp, shot, ["Unlock with passkey"]);

    // A trusted click, as a person's: the only kind the button reacts to.
    await button(page, "Unlock with passkey").click();

    await expect(
      page.getByRole("form", { name: "Unlock wallet" }).getByRole("alert")
    ).toContainText("Use your password");
    await expect(button(page, "Turn off passkey unlock")).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeEditable();
    await screenshot(page, { ...shot, state: "passkey-unlock-failed" });
  }
});

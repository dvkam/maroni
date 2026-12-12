import { type Page } from "@playwright/test";

import { type GallerySize } from "../apps";
import { openState, screenshot } from "../capture";
import { expectDialogCentred, sidewaysScrollers } from "../layout";
import { expect, test } from "../test";

// apps/desktop/src/components/Onboarding/restoreBackupFile/RestoreBackupPassword.tsx, and
// packages/state/src/hooks/encryptedBackupFile.ts for the message of a wrong password.
const TITLE = "Backup File Password";
const TEXT = "This backup file is encrypted. Enter the password it was saved with.";
const WRONG = "Wrong password, or the file is damaged.";

const step = {
  entry: "onboarding/steps",
  state: "backup-file-password",
  theme: "desktop",
} as const;
// A window narrower than the default one.
const NARROW: GallerySize = { name: "1200", width: 1200, height: 1024, isPhone: false };

const passwordField = (page: Page) => page.getByLabel("Password", { exact: true });

// What has the focus: a control by its label or its text, and whether it is in the dialog.
const focused = async (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return {
      name:
        element === null ? "" : (element.getAttribute("aria-label") ?? element.textContent.trim()),
      inDialog: (element?.closest('[role="dialog"]') ?? null) !== null,
    };
  });

test("the password step takes the focus on its field and fits the window", async ({
  page,
  galleryApp,
}) => {
  await openState(page, galleryApp, step, [TITLE, TEXT]);
  const dialog = page.getByRole("dialog");

  await expect(passwordField(page)).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Import Wallet" })).toBeDisabled();
  expect(await sidewaysScrollers(page)).toEqual([]);
  await expectDialogCentred(page, dialog);

  await page.setViewportSize({ width: NARROW.width, height: NARROW.height });
  expect(await sidewaysScrollers(page)).toEqual([]);
  await expectDialogCentred(page, dialog);
  await screenshot(page, { ...step, size: NARROW });
});

test("a wrong password, sent with Enter, is said at the field and tied to it", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  await openState(page, galleryApp, step, [TITLE]);
  const field = passwordField(page);

  await field.fill("not the file password");
  await page.keyboard.press("Enter");

  await expect(field).toHaveAccessibleDescription(WRONG);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("alert")).toHaveText(WRONG);
  // Nothing was restored: the step is still there, with what was typed.
  await expect(page.getByRole("heading", { name: TITLE })).toBeVisible();
  await expect(field).toHaveValue("not the file password");
  expect(await sidewaysScrollers(page)).toEqual([]);
  await screenshot(page, { ...step, state: "backup-file-password-wrong", size: gallerySize });

  // Editing the password takes the message away.
  await field.press("End");
  await page.keyboard.type("!");
  await expect(field).not.toHaveAccessibleDescription(WRONG);
});

test("every control of the password step is reached with Tab, Back included", async ({
  page,
  galleryApp,
}) => {
  await openState(page, galleryApp, step, [TITLE]);
  await passwordField(page).fill("a password");

  const reached = new Set<string>();
  for (let press = 1; press <= 8; press++) {
    await page.keyboard.press("Tab");
    await expect
      .poll(async () => (await focused(page)).inDialog, { message: `Tab ${press} left the dialog` })
      .toBe(true);
    reached.add((await focused(page)).name);
  }
  expect([...reached]).toEqual(
    expect.arrayContaining(["Back", "Close", "Password", "Show Password", "Import Wallet"])
  );
});

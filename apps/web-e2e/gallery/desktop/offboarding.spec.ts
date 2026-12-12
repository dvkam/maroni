import { type Page } from "@playwright/test";

import { openState, screenshot } from "../capture";
import { expectDialogCentred, sidewaysScrollers } from "../layout";
import { expect, test } from "../test";

// apps/desktop/src/components/Offboarding/IncompleteWipe.tsx
const TITLE = "Some data may remain on this computer";
const TEXT =
  "Your wallet has been removed from Maroni, but Maroni could not delete all of its files. Some of your data may remain on this computer.";
const FAILED_AGAIN = "Maroni tried again and still could not delete all of its files.";

const incomplete = { entry: "offboarding/dialog", state: "incomplete", theme: "desktop" } as const;
const form = { entry: "offboarding/dialog", state: "form", theme: "desktop" } as const;

// The text of the element that has the focus, and whether it is inside the dialog.
const focused = async (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return {
      name: element === null ? "" : element.textContent.trim(),
      inDialog: (element?.closest('[role="dialog"]') ?? null) !== null,
    };
  });

// Presses Tab and waits for the focus to settle: the dialog's focus guards, at its edges, take
// the focus for a moment and hand it to the dialog's first or last control.
const tabInDialog = async (page: Page, press: number) => {
  await page.keyboard.press("Tab");
  await expect
    .poll(async () => (await focused(page)).inDialog, {
      message: `Tab ${press} left the dialog for "${(await focused(page)).name}"`,
    })
    .toBe(true);
  return focused(page);
};

test("after an incomplete wipe the dialog cannot be dismissed and keeps the focus", async ({
  page,
  galleryApp,
}) => {
  await openState(page, galleryApp, incomplete, [TITLE]);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(TEXT)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Try again" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("heading", { name: TITLE })).toBeVisible();
  // Beside the dialog, on its backdrop.
  await page.mouse.click(8, 8);
  await expect(dialog.getByRole("heading", { name: TITLE })).toBeVisible();

  // Tab goes round the two actions and never leaves the dialog.
  const reached = new Set<string>();
  for (let press = 1; press <= 6; press++) {
    reached.add((await tabInDialog(page, press)).name);
  }
  expect([...reached].toSorted()).toEqual(["Continue", "Try again"]);

  expect(await sidewaysScrollers(page)).toEqual([]);
  await expectDialogCentred(page, dialog);
  await expect(page.locator("html")).not.toHaveAttribute("data-offboarding-finished");
});

test("Try again says once that it failed again, and Continue finishes", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  await openState(page, galleryApp, incomplete, [TITLE]);
  const dialog = page.getByRole("dialog");
  const tryAgain = dialog.getByRole("button", { name: "Try again" });

  await tryAgain.click();
  await expect(dialog.getByRole("status")).toHaveText(FAILED_AGAIN);
  await expect(tryAgain).toBeEnabled();
  await tryAgain.click();
  await expect(tryAgain).toBeEnabled();
  await expect(dialog.getByText(FAILED_AGAIN)).toHaveCount(1);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(tryAgain).toBeFocused();
  expect(await sidewaysScrollers(page)).toEqual([]);
  await screenshot(page, { ...incomplete, state: "failed-again", size: gallerySize });

  // By keyboard, as a person who does not use the mouse would.
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Continue" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-offboarding-finished", "true");
  await expect(tryAgain).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Continue" })).toBeDisabled();
});

test("the off-boarding form is reached by keyboard and can still be closed", async ({
  page,
  galleryApp,
}) => {
  await openState(page, galleryApp, form, ["Off-board Wallet"]);
  const dialog = page.getByRole("dialog");
  const reached = new Set<string>();
  for (let press = 1; press <= 6; press++) {
    await tabInDialog(page, press);
    // A control by its label, its placeholder, its role or its text.
    reached.add(
      await page.evaluate(() => {
        const element = document.activeElement;
        if (element === null) {
          return "";
        }
        return (
          element.getAttribute("aria-label") ??
          element.getAttribute("placeholder") ??
          (element.getAttribute("type") === "checkbox" ? "checkbox" : null) ??
          element.getAttribute("role") ??
          element.textContent.trim()
        );
      })
    );
  }
  // Confirm stays disabled, out of the Tab order, until both confirmations are given.
  expect([...reached]).toEqual(
    expect.arrayContaining(["Close", "checkbox", "Enter code word to confirm"])
  );
  await dialog.getByRole("checkbox").check();
  await dialog.getByPlaceholder("Enter code word to confirm").fill("wasabi");
  const confirm = dialog.getByRole("button", { name: "Confirm" });
  await expect(confirm).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  expect(await sidewaysScrollers(page)).toEqual([]);

  // Nothing has started, so Escape still closes it.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

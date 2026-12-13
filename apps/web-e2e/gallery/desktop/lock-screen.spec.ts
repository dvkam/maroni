import { type Page } from "@playwright/test";

import { type GallerySize } from "../apps";
import { openState, screenshot } from "../capture";
import { tabTo } from "../keyboard";
import { sidewaysScrollers } from "../layout";
import { expect, test } from "../test";

// apps/desktop/src/vault/LockScreen.tsx; the gallery entry answers every password as wrong.
const TITLE = "Unlock Maroni";
const LINE = "Enter your password to open your wallet.";
const WRONG = "Wrong password.";

const entry = "lock-screen/screen";
const shotOf = (state: string) => ({ entry, state, theme: "desktop" }) as const;
// A window narrower than the default one.
const NARROW: GallerySize = { name: "1200", width: 1200, height: 800, isPhone: false };

const passwordField = (page: Page) => page.getByLabel("Password", { exact: true });

const focusedName = async (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return element === null
      ? ""
      : (element.getAttribute("aria-label") ?? element.textContent.trim());
  });

test("the lock screen gives its field the focus and fits the window", async ({
  page,
  galleryApp,
}) => {
  await openState(page, galleryApp, shotOf("locked"), [TITLE, LINE]);

  await expect(passwordField(page)).toBeFocused();
  await expect(page.getByRole("button", { name: "Unlock" })).toBeDisabled();
  expect(await sidewaysScrollers(page)).toEqual([]);

  await page.setViewportSize({ width: NARROW.width, height: NARROW.height });
  expect(await sidewaysScrollers(page)).toEqual([]);
  await screenshot(page, { ...shotOf("locked"), size: NARROW });
});

test("Enter sends the password, and a wrong one is said at the field", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  await openState(page, galleryApp, shotOf("locked"), [TITLE]);
  const field = passwordField(page);

  await field.fill("not the password");
  await page.keyboard.press("Enter");

  await expect(field).toHaveAccessibleDescription(WRONG);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("alert")).toHaveText(WRONG);
  await expect(field).toHaveValue("not the password");
  expect(await sidewaysScrollers(page)).toEqual([]);
  await screenshot(page, { ...shotOf("wrong-password"), size: gallerySize });

  // Editing the password takes the message away.
  await page.keyboard.type("!");
  await expect(field).not.toHaveAccessibleDescription(WRONG);
});

test("during a wait after wrong passwords, a password is refused at the field without being checked", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  await openState(page, galleryApp, shotOf("wrong-password-wait"), [TITLE]);
  const field = passwordField(page);
  const card = page.getByTestId("lock-screen-card");
  const before = await card.boundingBox();

  await field.fill("the password");
  await page.keyboard.press("Enter");

  await expect(field).toHaveAccessibleDescription(
    /^Too many attempts\. Try again in .+\. The password was not checked\.$/
  );
  await expect(page.getByRole("alert")).toContainText("The password was not checked.");
  // The two lines of the message have their room: the card neither grows nor moves.
  expect(await card.boundingBox()).toEqual(before);
  await expect(field).toBeFocused();
  await screenshot(page, { ...shotOf("wrong-password-wait"), size: gallerySize });
});

test("Tab reaches every control of the lock screen, and Off-board opens its dialog", async ({
  page,
  galleryApp,
}) => {
  await openState(page, galleryApp, shotOf("locked"), [TITLE]);
  await passwordField(page).fill("a password");

  const reached = new Set<string>();
  for (let press = 0; press < 8; press++) {
    await page.keyboard.press("Tab");
    reached.add(await focusedName(page));
  }
  expect([...reached]).toEqual(
    expect.arrayContaining(["Password", "Show Password", "Unlock", "Off-board"])
  );

  await tabTo(page, page.getByRole("button", { name: "Off-board" }));
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Off-board Wallet" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("a wallet that cannot be read offers Off-board alone, reached with Tab", async ({
  page,
  galleryApp,
}) => {
  await openState(page, galleryApp, shotOf("unreadable"), ["Maroni can't open this wallet"]);
  await expect(passwordField(page)).toHaveCount(0);

  await tabTo(page, page.getByRole("button", { name: "Off-board" }));
  await page.keyboard.press("Enter");

  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Off-board Wallet" })
  ).toBeVisible();
  expect(await sidewaysScrollers(page)).toEqual([]);
});

test("an earlier wallet without a password has one chosen, with the focus on its field", async ({
  page,
  galleryApp,
}) => {
  await openState(page, galleryApp, shotOf("earlier-no-password"), ["Choose a password"]);

  await expect(passwordField(page)).toBeFocused();
  await expect(page.getByRole("button", { name: "Encrypt and open" })).toBeDisabled();
  await passwordField(page).fill("Chosen password 42!");
  await page.getByLabel("Confirm Password", { exact: true }).fill("Chosen password 42!");
  await expect(page.getByRole("button", { name: "Encrypt and open" })).toBeEnabled();
  expect(await sidewaysScrollers(page)).toEqual([]);
});

test("a failed conversion is said above the form, which stays usable", async ({
  page,
  galleryApp,
}) => {
  await openState(page, galleryApp, shotOf("failed-conversion"), [TITLE]);
  // The encryption of an earlier wallet is tried again as that.
  await expect(
    page.getByText(
      "Maroni now encrypts your whole wallet on this computer. Enter your password to encrypt it and open it."
    )
  ).toBeVisible();

  await expect(page.getByRole("alert")).toHaveText(
    "Maroni couldn't encrypt your wallet. Nothing was removed. Try again."
  );
  await expect(passwordField(page)).toBeFocused();
  expect(await sidewaysScrollers(page)).toEqual([]);
});

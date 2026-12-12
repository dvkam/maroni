import { type Locator, type Page } from "@playwright/test";

import { type Shot, openState, screenshot, settle } from "../capture";
import { colorsOf, contrast, resolvedColor } from "../layout";
import { expect, test } from "../test";

// The desktop's primary button has black text on its blue fill: white on that blue stood 3:1,
// black stands 7:1, and 7.9:1 on the lighter blue under the pointer.
const AA_TEXT = 4.5;
// The fixture wallet's password (apps/desktop/gallery/fixtures.ts).
const PASSWORD = "123123123";

const shotOf = (entry: string, state: string, size: Shot["size"]): Shot => ({
  entry,
  state,
  theme: "desktop",
  size,
});

type Measured = { what: string; enabled: boolean; color: string; resting: number; hovered: number };

/** A button's text colour and its contrast on its fill, at rest and under the pointer. */
const measure = async (page: Page, button: Locator, what: string): Promise<Measured> => {
  await page.mouse.move(0, 0);
  await settle(page);
  const resting = await colorsOf(button);
  await button.hover();
  await settle(page);
  const hovered = await colorsOf(button);
  await page.mouse.move(0, 0);
  return {
    what,
    enabled: await button.isEnabled(),
    color: await button.evaluate(element => getComputedStyle(element).color),
    resting: contrast(resting.color, resting.background),
    hovered: contrast(hovered.color, hovered.background),
  };
};

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).first();

test("the primary buttons of the desktop have black text on their blue", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const measured: Measured[] = [];

  const welcome = shotOf("welcome/screen", "default", gallerySize);
  await openState(page, galleryApp, welcome, ["Get started"]);
  await settle(page);
  await screenshot(page, { ...welcome, state: "primary-text" });
  measured.push(await measure(page, button(page, "Get started"), "Get started"));

  const step = shotOf("onboarding/steps", "name-account", gallerySize);
  await openState(page, galleryApp, step, ["Account name"]);
  await settle(page);
  await screenshot(page, { ...step, state: "primary-text" });
  measured.push(await measure(page, button(page, "Continue"), "Continue of an onboarding step"));

  const batch = shotOf("batch/page", "three-transfers", gallerySize);
  await openState(page, galleryApp, batch, ["3 operations"]);
  await settle(page);
  await screenshot(page, { ...batch, state: "primary-text" });
  measured.push(await measure(page, button(page, "Send"), "Send in the top bar"));
  measured.push(await measure(page, button(page, "Submit Batch"), "Submit Batch"));

  const sign = shotOf("signing-checks/sign-payload", "clear", gallerySize);
  await openState(page, galleryApp, sign, ["No problems found"]);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.mouse.move(0, 0);
  await settle(page);
  await screenshot(page, { ...sign, state: "primary-text" });
  measured.push(
    await measure(page, dialog.getByRole("button", { name: "Sign", exact: true }), "Sign")
  );

  const black = await resolvedColor(page, "var(--maroni-color-black)");
  for (const { what, enabled, color, resting, hovered } of measured) {
    expect(enabled, `${what} can be pressed`).toBe(true);
    expect(color, `${what}: text`).toBe(black);
    expect(resting, `${what}: text on the fill`).toBeGreaterThanOrEqual(AA_TEXT);
    expect(hovered, `${what}: text on the fill under the pointer`).toBeGreaterThanOrEqual(AA_TEXT);
  }
});

test("a disabled primary button keeps the theme's disabled look", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const eula = shotOf("onboarding/steps", "eula", gallerySize);
  await openState(page, galleryApp, eula, ["Accept to Continue"]);
  await page.mouse.move(0, 0);
  await settle(page);
  await screenshot(page, { ...eula, state: "primary-text-disabled" });
  const continueButton = button(page, "Continue");
  await expect(continueButton).toBeDisabled();
  await expect(continueButton).toHaveCSS(
    "background-color",
    await resolvedColor(page, "var(--maroni-color-gray-500)")
  );
  await expect(continueButton).toHaveCSS(
    "color",
    await resolvedColor(page, "var(--maroni-color-gray-450)")
  );
});

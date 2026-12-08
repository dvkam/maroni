import { type Page, expect, test } from "@playwright/test";
import { InMemorySigner } from "@taquito/signer";

import { MaroniUiDriver } from "./MaroniUi";

const secretKey = async () =>
  InMemorySigner.fromFundraiser(
    "ui-test@example.invalid",
    "public test data",
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"
  ).secretKey();

const control = async (ui: MaroniUiDriver, label: string | RegExp, role?: string) => {
  const matches = (await ui.list()).filter(
    item =>
      item.visible &&
      (role === undefined || item.role === role) &&
      (typeof label === "string" ? label === item.label : label.test(item.label))
  );
  expect(matches, `visible control matching ${label}`).toHaveLength(1);
  return matches[0]!;
};

const measure = async (page: Page, ui: MaroniUiDriver, name: string) => {
  const cataloged = new Set((await ui.list()).map(item => item.id));
  const ids = await page
    .locator(
      "a[href],button,input:not([type=hidden]),select,textarea,form,summary,[contenteditable=true],[role=tab],[role=menuitem],[data-maroni-control]"
    )
    .evaluateAll(elements => elements.map(item => item.getAttribute("data-maroni-control-id")));
  const registered = ids.filter(id => id !== null && cataloged.has(id)).length;
  console.log(`${name}: ${registered}/${ids.length} cataloged controls`);
  expect(ids.length).toBeGreaterThan(0);
  expect(registered).toBe(ids.length);
};

test("desktop renderer installs the interaction API before wallet initialization", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:3000");
  const ui = new MaroniUiDriver(page);
  expect(Array.isArray(await ui.list())).toBe(true);
});

test("web: import a secret key through the tabs and form via the API", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173");
  const ui = new MaroniUiDriver(page);
  await expect(page.getByRole("heading", { name: "Welcome to Maroni" })).toBeVisible();
  await measure(page, ui, "Web welcome");
  await ui.click((await control(ui, "I already have a wallet")).id);

  await expect(page.getByRole("heading", { name: "Import wallet" })).toBeVisible();
  await measure(page, ui, "Web import");
  await ui.press("ArrowRight", (await control(ui, "Seed phrase", "tab")).id);
  await expect(page.getByRole("textbox", { name: "Secret key" })).toBeVisible();
  await measure(page, ui, "Web key form");
  expect((await control(ui, "Next")).enabled).toBe(false);
  await ui.fill((await control(ui, "Secret key", "textarea")).id, await secretKey());
  await ui.press("Tab");
  const next = await control(ui, "Next");
  await ui.press("Enter", next.id);
  await expect(page.getByRole("heading", { name: "Almost there" })).toBeVisible();
  await expect(ui.click(next.id)).rejects.toThrow("Unknown or stale Maroni control");
  await ui.click((await control(ui, "Close")).id);
  await expect(page.getByRole("heading", { name: "Welcome to Maroni" })).toBeVisible();
});

import { type Page } from "@playwright/test";

import { GALLERY_APPS } from "../apps";
import { type Shot, entryStates, openState, screenshot, settle } from "../capture";
import { NARROWEST_PHONE_WIDTH } from "../entries";
import { unreadableText } from "../layout";
import { expect, test } from "../test";

const SIGN_PAGES = ["signing-checks/operation", "signing-checks/sign-payload", "batch/sign-page"];

// The widths a sign page is read at on a phone: the gallery's phone and the narrowest one.
const phoneWidths = (page: Page) => [page.viewportSize()?.width ?? 0, NARROWEST_PHONE_WIDTH];

for (const entry of SIGN_PAGES) {
  test(`${entry}: every address, hash and line of what is signed can be read in full`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    test.skip(!gallerySize.isPhone, "A sign page is widest at the laptop size.");
    const { states } = await entryStates(page, GALLERY_APPS.web, entry);
    const height = page.viewportSize()?.height ?? 0;
    for (const width of phoneWidths(page)) {
      await page.setViewportSize({ width, height });
      for (const state of states) {
        const shot: Shot = { entry, state: state.name, theme: "light", size: gallerySize };
        await openState(page, galleryApp, shot, state.texts);
        await settle(page);
        expect(
          await unreadableText(page.getByRole("dialog")),
          `${entry} ${state.name} at ${width}px`
        ).toEqual([]);
      }
    }
  });
}

test("a sign page's fee field is 16px, so a phone does not zoom into it", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot: Shot = {
    entry: "signing-checks/operation",
    state: "clear",
    theme: "light",
    size: gallerySize,
  };
  await openState(page, galleryApp, shot, ["No problems found"]);
  await page.getByRole("button", { name: "Advanced" }).click();
  const fields = page.getByRole("dialog").locator("input:not([type=hidden])");
  await expect(fields.first()).toBeVisible();
  const sizes = await fields.evaluateAll(inputs =>
    inputs.map(input => Number.parseFloat(getComputedStyle(input).fontSize))
  );
  expect(sizes.length).toBeGreaterThanOrEqual(3);
  for (const size of sizes) {
    expect(size, "the font size of a field").toBeGreaterThanOrEqual(16);
  }
});

for (const theme of ["light", "dark"] as const) {
  test(`a long backup file name wraps inside its button, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    test.skip(
      gallerySize.isPhone,
      "On a phone the import method is picked from a menu, not from tabs."
    );
    const shot: Shot = {
      entry: "onboarding/import-wallet",
      state: "no-wallet",
      theme,
      size: gallerySize,
    };
    await openState(page, galleryApp, shot, ["Backup"]);
    await page.getByRole("tab", { name: "Backup", exact: true }).click();
    const name = "maroni-backup-2026-12-11-main-and-savings-accounts-before-the-move.json";
    await page.getByTestId("file-input").setInputFiles({
      name,
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    const button = page.getByRole("button", { name, exact: true });
    await expect(button).toBeVisible();
    await settle(page);
    await screenshot(page, { ...shot, state: "long-backup-file-name" });
    const size = await button.evaluate(element => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(size.scrollWidth, "the button's content against its width").toBeLessThanOrEqual(
      size.clientWidth
    );
    expect(await unreadableText(button)).toEqual([]);
  });
}

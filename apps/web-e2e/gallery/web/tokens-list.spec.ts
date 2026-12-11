import { type Page } from "@playwright/test";

import { openState, record, screenshot } from "../capture";
import { expect, test } from "../test";

const SHOT = { entry: "tokens/list", state: "three-thousand-tokens", theme: "light" } as const;

// The numbers of the tokens whose rows are in the page: "Token 12" is 12.
const renderedTokens = async (page: Page) =>
  (
    await page
      .getByTestId("token-card")
      .getByText(/^Token \d+$/)
      .allTextContents()
  ).map(name => Number(name.slice("Token ".length)));

test("a list of 3,000 tokens renders a few rows, and the rows further down once it scrolls", async ({
  page,
  browser,
  galleryApp,
  gallerySize,
}, testInfo) => {
  const shot = { ...SHOT, size: gallerySize };
  await openState(page, galleryApp, shot, ["Token 0"]);

  // Each rendered row says where it is in the whole list.
  await expect(page.getByTestId("token-card").first()).toHaveAttribute("aria-setsize", "3000");
  const atTop = await renderedTokens(page);
  expect(atTop.length, "rows rendered for 3,000 tokens").toBeLessThan(40);
  expect(Math.min(...atTop)).toBe(0);

  await page.mouse.move(gallerySize.width / 2, gallerySize.height / 2);
  for (let step = 0; step < 20; step++) {
    await page.mouse.wheel(0, 1200);
  }
  await expect
    .poll(async () => Math.min(...(await renderedTokens(page))), {
      message: "the first rendered row after scrolling 24,000 pixels",
    })
    .toBeGreaterThan(100);
  expect((await renderedTokens(page)).length, "rows rendered after scrolling").toBeLessThan(40);
  await screenshot(page, { ...shot, state: "scrolled" });

  await record(browser, testInfo, galleryApp, { ...shot, state: "scroll" }, async on => {
    await openState(on, galleryApp, shot, ["Token 0"]);
    await on.mouse.move(gallerySize.width / 2, gallerySize.height / 2);
    // About three seconds of steady scrolling.
    for (let step = 0; step < 40; step++) {
      await on.mouse.wheel(0, 300);
      await on.waitForTimeout(70);
    }
    await expect(on.getByTestId("token-card").first()).toBeVisible();
  });
});

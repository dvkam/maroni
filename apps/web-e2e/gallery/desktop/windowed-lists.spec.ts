import { type Locator, type Page } from "@playwright/test";

import { openState, record, screenshot } from "../capture";
import { expect, test } from "../test";

// The numbers in the names of the rendered items: "Gallery NFT #12" and "Token 12" are 12.
const renderedNumbers = async (names: Locator) =>
  (await names.allTextContents()).map(name => Number(/(\d+)$/.exec(name.trim())?.[1] ?? NaN));

const scroll = async (page: Page, pixels: number, steps: number, pause = 0) => {
  await page.mouse.move(900, 600);
  for (let step = 0; step < steps; step++) {
    await page.mouse.wheel(0, pixels);
    if (pause > 0) {
      await page.waitForTimeout(pause);
    }
  }
};

const LISTS = [
  {
    what: "a gallery of 4,000 NFTs",
    shot: { entry: "nfts/gallery", state: "four-thousand-nfts", theme: "desktop" },
    first: "Gallery NFT #0",
    names: (page: Page) => page.getByTestId("nft-card-name"),
    items: (page: Page) => page.getByTestId("nft-card"),
    total: "4000",
    // 4 tiles a row at the window's default size, about 360 pixels high.
    maxRendered: 60,
  },
  {
    what: "3,000 tokens of two accounts",
    shot: { entry: "tokens/page", state: "three-thousand-tokens", theme: "desktop" },
    first: "Token 0",
    names: (page: Page) => page.getByTestId("token-tile").getByText(/^Token \d+$/),
    items: (page: Page) => page.getByTestId("token-tile"),
    total: undefined,
    maxRendered: 60,
  },
] as const;

for (const list of LISTS) {
  test(`${list.what} renders what is on screen, and the items further down once it scrolls`, async ({
    page,
    browser,
    galleryApp,
    gallerySize,
  }, testInfo) => {
    const shot = { ...list.shot, size: gallerySize };
    await openState(page, galleryApp, shot, [list.first]);
    if (list.total !== undefined) {
      await expect(list.items(page).first()).toHaveAttribute("aria-setsize", list.total);
    }
    const atTop = await renderedNumbers(list.names(page));
    expect(atTop.length, `items rendered for ${list.what}`).toBeLessThan(list.maxRendered);
    expect(Math.min(...atTop)).toBe(0);

    await scroll(page, 1200, 20);
    // Each account's list counts from 0, so the furthest item tells how far the lists went.
    await expect
      .poll(async () => Math.max(...(await renderedNumbers(list.names(page)))), {
        message: "the furthest rendered item after scrolling 24,000 pixels",
      })
      .toBeGreaterThan(100);
    expect((await renderedNumbers(list.names(page))).length).toBeLessThan(list.maxRendered);
    await screenshot(page, { ...shot, state: `${list.shot.state}-scrolled` });

    await record(browser, testInfo, galleryApp, { ...shot, state: "scroll" }, async on => {
      await openState(on, galleryApp, shot, [list.first]);
      // About three seconds of steady scrolling.
      await scroll(on, 300, 40, 70);
      await expect(list.items(on).first()).toBeVisible();
    });
  });
}

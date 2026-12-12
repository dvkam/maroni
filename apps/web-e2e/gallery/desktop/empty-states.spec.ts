import { DESKTOP_WINDOW } from "../apps";
import { type Shot, openState, screenshot, settle } from "../capture";
import { widows } from "../layout";
import { expect, test } from "../test";

// The smallest the Electron window gets (minWidth and minHeight in apps/desktop/public/electron.js).
const NARROWEST_WINDOW = { width: 1200, height: 900 };

for (const { entry, state } of [
  { entry: "batch/page", state: "empty" },
  { entry: "operations/page", state: "no-operations" },
  { entry: "nfts/gallery", state: "none" },
]) {
  test(`${entry} ${state}: the empty state leaves no last line stranded`, async ({
    page,
    galleryApp,
  }) => {
    for (const size of [DESKTOP_WINDOW, NARROWEST_WINDOW]) {
      await page.setViewportSize({ width: size.width, height: size.height });
      const shot: Shot = { entry, state, theme: "desktop", size: DESKTOP_WINDOW };
      await openState(page, galleryApp, shot);
      const message = page.getByTestId("empty-state-message");
      await expect(message).toBeVisible();
      await settle(page);
      if (size === DESKTOP_WINDOW) {
        await screenshot(page, { ...shot, state: `${state}-message` });
      }
      expect(await widows(message.locator("h1, h2, h3, p")), `at ${size.width}px`).toEqual([]);
    }
  });
}

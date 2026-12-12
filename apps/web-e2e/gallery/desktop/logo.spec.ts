import { type Shot, openState, screenshot } from "../capture";
import { expectLogoDrawn, logoLayout } from "../logo";
import { expect, test } from "../test";

test("the logo is drawn whole on the welcome screen", async ({ page, galleryApp, gallerySize }) => {
  const shot: Shot = {
    entry: "welcome/screen",
    state: "default",
    theme: "desktop",
    size: gallerySize,
  };
  await openState(page, galleryApp, shot, ["Welcome to Maroni"]);
  await screenshot(page, shot);
  const layout = await logoLayout(page);
  expectLogoDrawn(layout, 48);
  // The app is dark: the symbol sits on its app-icon tile.
  expect(layout.onTile, "the logo on its app-icon tile").toBe(true);
});

test("the side menu draws the logo whole when expanded and leaves it out when collapsed", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot: Shot = {
    entry: "batch/page",
    state: "three-transfers",
    theme: "desktop",
    size: gallerySize,
  };
  await openState(page, galleryApp, shot, ["3 operations"]);
  const layout = await logoLayout(page);
  expectLogoDrawn(layout, 38);
  expect(layout.onTile, "the logo on its app-icon tile").toBe(true);

  await page.getByTestId("collapse-menu-button").click();
  await expect(page.getByTestId("side-navbar-collapsed")).toBeVisible();
  await page.mouse.move(0, 0);
  await screenshot(page, { ...shot, state: "three-transfers-collapsed" });
  // The 80px collapsed menu has room for its icons only: the logo goes, rather than being cut.
  await expect(page.getByTestId("maroni-logo")).toHaveCount(0);
});

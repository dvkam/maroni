import { DESKTOP_WINDOW } from "../apps";
import { type Shot, openState, screenshot, settle } from "../capture";
import { expect, test } from "../test";

for (const count of [4, 120]) {
  test(`the collapsed menu's batch count sits on the icon's corner, ${count} queued`, async ({
    page,
    galleryApp,
  }) => {
    const shot: Shot = {
      entry: "batch/page",
      state: `count-${count}`,
      theme: "desktop",
      size: DESKTOP_WINDOW,
    };
    await openState(page, galleryApp, shot, [`Batch, ${count} operations`]);
    await page.getByTestId("collapse-menu-button").click();
    await expect(page.getByTestId("side-navbar-collapsed")).toBeVisible();
    await page.mouse.move(0, 0);
    await settle(page);
    await screenshot(page, { ...shot, state: `count-${count}-collapsed` });

    const { badge, icon } = await page.getByTestId("batch-count").evaluate(element => {
      const svg = element.parentElement?.querySelector("svg");
      if (svg === null || svg === undefined) {
        throw new Error("The batch item has an icon");
      }
      const [badgeBox, iconBox] = [element, svg].map(part => {
        const { top, right, bottom, left, width, height } = part.getBoundingClientRect();
        return { top, right, bottom, left, width, height };
      });
      if (badgeBox === undefined || iconBox === undefined) {
        throw new Error("The boxes of the batch item");
      }
      return { badge: badgeBox, icon: iconBox };
    });
    const middle = { x: icon.left + icon.width / 2, y: icon.top + icon.height / 2 };
    // The badge covers no more than the icon's top right quarter, and reaches past its corner.
    expect(badge.left, "the badge's left edge against the icon's middle").toBeGreaterThanOrEqual(
      middle.x
    );
    expect(badge.bottom, "the badge's bottom against the icon's middle").toBeLessThanOrEqual(
      middle.y
    );
    expect(badge.right, "the badge reaches the icon's right edge").toBeGreaterThan(icon.right);
    expect(badge.top, "the badge reaches above the icon").toBeLessThan(icon.top);
  });
}

test("the side menu's items are in the menu's text colour, with no underline", async ({
  page,
  galleryApp,
}) => {
  await openState(
    page,
    galleryApp,
    { entry: "batch/page", state: "three-transfers", theme: "desktop" },
    ["3 operations"]
  );
  const menu = page.getByTestId("side-navbar");
  const items = menu.getByRole("link");
  await expect(items).toHaveCount(8);
  const menuColor = await menu.evaluate(element => getComputedStyle(element).color);

  for (const item of await items.all()) {
    const name = await item.getAttribute("aria-label");
    const looks = await item.evaluate(element => {
      const label = element.querySelector("p");
      return {
        item: getComputedStyle(element).color,
        label: label === null ? undefined : getComputedStyle(label).color,
        underline: getComputedStyle(element).textDecorationLine,
      };
    });
    expect(looks, `the "${name}" item`).toEqual({
      item: menuColor,
      label: menuColor,
      underline: "none",
    });
  }
});

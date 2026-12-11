import { openState } from "../capture";
import { expect, test } from "../test";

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

import { type Locator, type Page } from "@playwright/test";

import { type Shot, openState, screenshot, settle } from "../capture";
import { expect, test } from "../test";

const THEMES = ["light", "dark"] as const;

const drawer = (page: Page) => page.getByRole("dialog");

// Scrolls the part of the drawer that scrolls with the wheel, as a person does, to its end.
const scrollToEnd = async (page: Page) => {
  const box = await drawer(page).boundingBox();
  await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + 400);
  for (let step = 0; step < 12; step++) {
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(50);
  }
  await settle(page);
};

const scrollUpABit = async (page: Page) => {
  await page.mouse.wheel(0, -150);
  await page.waitForTimeout(100);
  await settle(page);
};

/**
 * What is wrong at the top of a drawer: a back or close button that something else covers, and
 * the page's title, unless it is wholly out of view, cut by the top of the part that scrolls or
 * lying under a button. The content below the title scrolls out of view as any content does.
 */
const topProblems = async (dialog: Locator, title: string | undefined) =>
  dialog.evaluate((root, titleText) => {
    const problems: string[] = [];
    const buttons = [...root.querySelectorAll("button")].filter(button =>
      ["Go back", "Close"].includes(button.getAttribute("aria-label") ?? "")
    );
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (top === null || !button.contains(top)) {
        problems.push(`"${button.getAttribute("aria-label")}" is covered`);
      }
    }
    const headings = [...root.querySelectorAll("h1, h2, h3")].filter(
      heading =>
        heading.textContent === titleText && heading.checkVisibility({ visibilityProperty: true })
    );
    for (const heading of headings) {
      const box = heading.getBoundingClientRect();
      let scroller: Element | null = heading.parentElement;
      while (
        scroller !== null &&
        !["auto", "scroll"].includes(getComputedStyle(scroller).overflowY)
      ) {
        scroller = scroller.parentElement;
      }
      const frame = (scroller ?? root).getBoundingClientRect();
      // Moved wholly above the part that scrolls, the title is out of view, clipped by it.
      if (box.bottom <= frame.top + 1) {
        continue;
      }
      if (box.top < frame.top - 1) {
        problems.push(`"${heading.textContent}" is cut by the top of the scrolling part`);
      }
      for (const button of buttons) {
        const area = button.getBoundingClientRect();
        if (
          box.left < area.right &&
          area.left < box.right &&
          box.top < area.bottom &&
          area.top < box.bottom
        ) {
          problems.push(
            `"${heading.textContent}" lies under "${button.getAttribute("aria-label")}"`
          );
        }
      }
    }
    return problems;
  }, title);

// Every drawer page: the menu's sub-pages, which have a back button, and the drawers that open
// alone. Each opens with its texts and, for a sub-page, the menu item that leads to it.
const PAGES = [
  { entry: "settings/menu", state: "default", via: "Security", title: "Security" },
  { entry: "security/panel", state: "running-wait", title: "Security" },
  { entry: "settings/network-menu", state: "custom-network" },
  { entry: "batch/cart", state: "several-accounts", title: "Batch" },
  { entry: "nfts/drawer", state: "default" },
] as const;

for (const theme of THEMES) {
  for (const drawerPage of PAGES) {
    const name = "via" in drawerPage ? `${drawerPage.entry} > ${drawerPage.via}` : drawerPage.entry;
    test(`${name}: scrolled, its buttons stay on top and its title whole, ${theme}`, async ({
      page,
      galleryApp,
      gallerySize,
    }) => {
      const shot: Shot = {
        entry: drawerPage.entry,
        state: drawerPage.state,
        theme,
        size: gallerySize,
      };
      await openState(page, galleryApp, shot);
      await expect(drawer(page)).toBeVisible();
      if ("via" in drawerPage) {
        await drawer(page).getByRole("button", { name: drawerPage.via, exact: true }).click();
        await expect(drawer(page).getByRole("button", { name: "Go back" })).toBeVisible();
      }
      if ("title" in drawerPage) {
        await expect(drawer(page).getByRole("heading", { name: drawerPage.title })).toBeVisible();
      }
      const title = "title" in drawerPage ? drawerPage.title : undefined;
      await settle(page);
      expect(await topProblems(drawer(page), title), "opened").toEqual([]);

      // Checked before the screenshot, which makes the window tall enough to show the whole
      // drawer and so scrolls it back to the top.
      await scrollToEnd(page);
      const scrolledDown = await topProblems(drawer(page), title);
      await scrollUpABit(page);
      const scrolledUp = await topProblems(drawer(page), title);
      await scrollToEnd(page);
      await screenshot(page, {
        ...shot,
        state: `${drawerPage.state}-scrolled${"via" in drawerPage ? `-${drawerPage.via.toLowerCase()}` : ""}`,
      });
      expect(scrolledDown, "scrolled down").toEqual([]);
      expect(scrolledUp, "scrolled back up a little").toEqual([]);
    });
  }
}

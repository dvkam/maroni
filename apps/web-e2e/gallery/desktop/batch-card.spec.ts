import { type Page } from "@playwright/test";

import { DESKTOP_WINDOW } from "../apps";
import { type Shot, openState, screenshot, settle } from "../capture";
import { expect, test } from "../test";

// The smallest the Electron window gets (minWidth and minHeight in apps/desktop/public/electron.js).
const NARROWEST_WINDOW = { width: 1200, height: 900 };

const card = (page: Page) => page.locator("[data-batch-account]").first();

const open = async (page: Page, galleryApp: Parameters<typeof openState>[1], state: string) => {
  const shot: Shot = { entry: "batch/page", state, theme: "desktop", size: DESKTOP_WINDOW };
  await openState(page, galleryApp, shot);
  await expect(card(page)).toBeVisible();
  await page.mouse.move(0, 0);
  await settle(page);
  return shot;
};

test("an account's batch is a card of its own, with one look for removing", async ({
  page,
  galleryApp,
}) => {
  const shot = await open(page, galleryApp, "three-transfers");
  await screenshot(page, { ...shot, state: "three-transfers-card" });

  const looks = async (name: string) =>
    card(page)
      .getByRole("button", { name, exact: true })
      .evaluate(button => {
        const style = getComputedStyle(button);
        const { width, height } = button.getBoundingClientRect();
        return { background: style.backgroundColor, color: style.color, width, height };
      });
  expect(await looks("Clear batch"), "Clear batch against a row's Remove").toEqual(
    await looks("Remove operation 1")
  );

  // The list's own colour is the page's, so the edge is what sets it apart.
  const edge = await card(page).evaluate(section => {
    const style = getComputedStyle(section);
    const list = section.lastElementChild;
    const listColor = list === null ? "" : getComputedStyle(list).backgroundColor;
    return { width: style.borderTopWidth, color: style.borderTopColor, list: listColor };
  });
  expect(edge.width, "the card's edge").toBe("1px");
  expect(edge.color, "the card's edge against its list").not.toBe(edge.list);

  // The account's glow fades out inside the header: its centre's offset plus its radius.
  const glow = await card(page)
    .getByTestId("header")
    .evaluate(header => ({
      image: getComputedStyle(header).backgroundImage,
      height: header.getBoundingClientRect().height,
    }));
  const centre = /at (-?[\d.]+)px (-?[\d.]+)px/.exec(glow.image);
  const radius = /(?:transparent|rgba\(0, 0, 0, 0\)) ([\d.]+)px/.exec(glow.image);
  expect(centre, "the glow's centre").not.toBeNull();
  expect(radius, "the glow's radius").not.toBeNull();
  expect(Number(centre?.[2]) + Number(radius?.[1]), "where the glow ends").toBeLessThanOrEqual(
    glow.height
  );
});

test("the CSV format sits under the import, not as a column beside it", async ({
  page,
  galleryApp,
}) => {
  await open(page, galleryApp, "three-transfers");
  const button = page.getByRole("button", { name: "Import CSV file" });
  const importButton = await button.boundingBox();
  // The text the button is described by.
  const helpId = (await button.getAttribute("aria-describedby")) ?? "";
  const help = await page.locator(`[id="${helpId}"]`).boundingBox();
  const queued = await page.getByText(/^Queued on /).boundingBox();
  expect(help?.y ?? 0, "the format's top against the button's bottom").toBeGreaterThanOrEqual(
    (importButton?.y ?? 0) + (importButton?.height ?? 0)
  );
  expect(help?.x, "the format starts at the page's text").toBeCloseTo(queued?.x ?? 0, 0);
});

test("a long account name gives way to the operation count", async ({ page, galleryApp }) => {
  for (const size of [DESKTOP_WINDOW, NARROWEST_WINDOW]) {
    await page.setViewportSize({ width: size.width, height: size.height });
    const shot = await open(page, galleryApp, "worst-case");
    if (size === NARROWEST_WINDOW) {
      await screenshot(page, { ...shot, state: "worst-case-narrowest" });
    }
    const header = card(page).getByTestId("header");
    // The right edge of whatever the account shows: its name, its address, its balance.
    const accountRight = await header
      .getByTestId("account-small-tile")
      .evaluate(tile =>
        Math.max(
          ...[...tile.querySelectorAll("h1, h2, h3, p")].map(
            element => element.getBoundingClientRect().right
          )
        )
      );
    const count = await header.getByTestId("operation-count").boundingBox();
    expect(
      accountRight,
      `the account's right edge against the count at ${size.width}px`
    ).toBeLessThanOrEqual(count?.x ?? 0);
    const label = header.getByTestId("account-small-tile-label");
    const overflow = await label.evaluate(element => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
      ellipsis: getComputedStyle(element).textOverflow,
      lines: Math.round(
        element.scrollHeight / Number.parseFloat(getComputedStyle(element).lineHeight)
      ),
    }));
    expect(overflow.lines, `the name's lines at ${size.width}px`).toBe(1);
    if (overflow.scroll > overflow.client) {
      expect(overflow.ellipsis, "a cut name ends in an ellipsis").toBe("ellipsis");
      await expect(label).toHaveAttribute("title", /Wiśniewska-Kowalczyk$/);
    }
  }
});

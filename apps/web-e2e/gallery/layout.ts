import { type Locator, type Page } from "@playwright/test";

import { expect } from "./test";

/** The colour a CSS colour value resolves to on the page, written as getComputedStyle writes it. */
export const resolvedColor = async (page: Page, value: string) =>
  page.evaluate(css => {
    const probe = document.createElement("span");
    probe.style.color = css;
    document.body.append(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }, value);

// A dialog of the apps' modal sits in the modal's viewport, the element that scrolls.
const modalScrollTop = async (dialog: Locator) =>
  dialog.evaluate(element => element.parentElement?.scrollTop ?? 0);

const pageScrollTop = async (page: Page) =>
  page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);

/**
 * Checks a dialog taller than the window: it opens with its top, and the close button there, in
 * view; the wheel scrolls the modal down to `last`, the end of the dialog, and leaves the page
 * behind where it was.
 */
export const expectTallDialogReachable = async (
  page: Page,
  dialog: Locator,
  { close, last }: { close: Locator; last: Locator }
) => {
  const windowHeight = page.viewportSize()?.height ?? 0;
  await expect
    .poll(async () => (await dialog.boundingBox())?.height ?? 0, {
      message: "the dialog is taller than the window",
    })
    .toBeGreaterThan(windowHeight);
  expect(await modalScrollTop(dialog), "the modal opens scrolled to the top").toBe(0);
  await expect
    .poll(async () => (await dialog.boundingBox())?.y ?? -1, {
      message: "the top of the dialog, from the top of the window",
    })
    .toBeGreaterThanOrEqual(0);
  await expect(close).toBeInViewport();

  const pageBefore = await pageScrollTop(page);
  const box = await dialog.boundingBox();
  await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) / 2, windowHeight / 2);
  await expect(async () => {
    await page.mouse.wheel(0, 600);
    await expect(last).toBeInViewport({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  expect(await modalScrollTop(dialog), "the modal scrolled").toBeGreaterThan(0);
  expect(await pageScrollTop(page), "the page behind the modal").toBe(pageBefore);
};

/** Checks that a dialog that fits the window sits in the middle of it. */
export const expectDialogCentred = async (page: Page, dialog: Locator) => {
  const windowHeight = page.viewportSize()?.height ?? 0;
  await expect
    .poll(
      async () => {
        const box = await dialog.boundingBox();
        return box === null ? Infinity : Math.abs(box.y + box.height / 2 - windowHeight / 2);
      },
      { message: "how far the middle of the dialog is from the middle of the window" }
    )
    .toBeLessThanOrEqual(1);
};

/**
 * Checks that the payload box of a signing dialog shows all of what is signed: nothing runs past
 * its sides, and a payload taller than the box scrolls inside it and the dialog says so.
 */
export const expectPayloadReadable = async (dialog: Locator, { scrolls }: { scrolls: boolean }) => {
  const box = dialog.getByRole("region", { name: "Payload", exact: true });
  const hint = dialog.getByText("Scroll the box to read the whole payload.", { exact: true });
  const size = await box.evaluate(element => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  }));
  expect(size.scrollWidth, "the payload's width against its box's").toBeLessThanOrEqual(
    size.clientWidth
  );
  expect(size.scrollHeight > size.clientHeight, "the payload is taller than its box").toBe(scrolls);
  if (scrolls) {
    await expect(hint).toBeVisible();
    await expect(box).toHaveAccessibleDescription("Scroll the box to read the whole payload.");
  } else {
    await expect(hint).toBeHidden();
  }
};

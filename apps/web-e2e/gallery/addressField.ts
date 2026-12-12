import { type Page } from "@playwright/test";

import { type Shot, openState, screenshot, settle } from "./capture";
import { type GalleryApp } from "./apps";
import { expect } from "./test";

/**
 * Checks an address field of a send form: its selected address is a group named by the field's
 * label, Tab reaches it, Enter clears it and leaves the focus in the field's input, which is named
 * by the label too.
 */
export const expectAddressFieldOperable = async (
  page: Page,
  app: GalleryApp,
  shot: Shot,
  { label, texts }: { label: string; texts: readonly string[] }
) => {
  await openState(page, app, shot, texts);
  const selected = page.getByRole("group", { name: label, exact: true });
  await expect(selected, `the selected address of ${label}`).toBeVisible();
  const clear = selected.getByRole("button", { name: "Clear address", exact: true });

  for (let stop = 0; stop < 30; stop++) {
    await page.keyboard.press("Tab");
    if (await clear.evaluate(button => button === document.activeElement)) {
      break;
    }
  }
  await expect(clear, "Tab reaches the selected address").toBeFocused();
  await settle(page);
  await screenshot(page, { ...shot, state: `${shot.state}-selected-address-focused` });

  // The button covers the selected address: a press anywhere on it is a press on the button.
  const covers = await selected.evaluate(group => {
    const box = group.getBoundingClientRect();
    const middle = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return middle?.closest("button")?.getAttribute("aria-label") ?? null;
  });
  expect(covers, "what a press on the middle of the selected address reaches").toBe(
    "Clear address"
  );

  await page.keyboard.press("Enter");
  const input = page.getByRole("textbox", { name: label, exact: true });
  await expect(input, "Enter clears the address and leaves the focus in the field").toBeFocused();
};

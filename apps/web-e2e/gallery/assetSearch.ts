import { type Page } from "@playwright/test";

import { type GalleryApp, type GallerySize, type GalleryTheme } from "./apps";
import { openState, screenshot } from "./capture";
import { expect } from "./test";

/**
 * Captures the search palette with a query that finds some tokens, one that finds nothing, and
 * the active option moved with the arrow keys.
 */
export const captureSearchStates = async (
  page: Page,
  app: GalleryApp,
  shot: { entry: string; state: string; theme: GalleryTheme; size: GallerySize }
) => {
  const search = page.getByRole("combobox", { name: "Search tokens and NFTs" });
  const options = page.getByRole("option");

  await openState(page, app, shot, ["Token 0"]);
  await search.fill("Token 1");
  await expect(options.first()).toContainText("Token 1");
  await screenshot(page, { ...shot, state: "query-token-1" });

  await search.fill("zzz");
  await expect(page.getByText("Nothing found")).toBeVisible();
  await screenshot(page, { ...shot, state: "nothing-found" });

  await search.fill("");
  await expect(options.first()).toBeVisible();
  await search.press("ArrowDown");
  await search.press("ArrowDown");
  await expect(options.nth(2)).toHaveAttribute("aria-selected", "true");
  await screenshot(page, { ...shot, state: "third-option-active" });
};

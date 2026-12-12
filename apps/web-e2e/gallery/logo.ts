import { type Page } from "@playwright/test";

import { expect } from "./test";

/** Where the app's logo is drawn, and what of it a scrolling or clipping box around it cuts off. */
export type LogoLayout = {
  readonly width: number;
  readonly height: number;
  /** The painted extent of the artwork inside the logo, in CSS pixels. */
  readonly artwork: { readonly width: number; readonly height: number };
  /** The app-icon tile behind the symbol, drawn on dark surfaces. */
  readonly onTile: boolean;
  /** The boxes that cut the logo off: the window, or an ancestor that clips its content. */
  readonly clippedBy: readonly string[];
};

/** Measures the one logo on the screen. */
export const logoLayout = async (page: Page): Promise<LogoLayout> => {
  const logo = page.getByTestId("maroni-logo");
  await expect(logo, "one logo on the screen").toHaveCount(1);
  await expect(logo).toBeVisible();
  return logo.evaluate(element => {
    const svg = element;
    const box = svg.getBoundingClientRect();
    const paths = [...svg.querySelectorAll("path, rect")].map(part => part.getBoundingClientRect());
    const left = Math.min(...paths.map(part => part.left));
    const right = Math.max(...paths.map(part => part.right));
    const top = Math.min(...paths.map(part => part.top));
    const bottom = Math.max(...paths.map(part => part.bottom));
    const clippedBy: string[] = [];
    const outside = (outer: { left: number; right: number; top: number; bottom: number }) =>
      box.left < outer.left - 0.5 ||
      box.right > outer.right + 0.5 ||
      box.top < outer.top - 0.5 ||
      box.bottom > outer.bottom + 0.5;
    if (outside({ left: 0, top: 0, right: innerWidth, bottom: innerHeight })) {
      clippedBy.push("the window");
    }
    for (let node = svg.parentElement; node !== null; node = node.parentElement) {
      const style = getComputedStyle(node);
      const clips =
        style.overflowX !== "visible" ||
        style.overflowY !== "visible" ||
        style.clipPath !== "none" ||
        /paint|strict|content/.test(style.contain);
      if (clips && outside(node.getBoundingClientRect())) {
        const testId = node.getAttribute("data-testid");
        clippedBy.push(
          `${node.tagName.toLowerCase()}${testId === null ? "" : `[data-testid="${testId}"]`}`
        );
      }
    }
    return {
      width: box.width,
      height: box.height,
      artwork: { width: right - left, height: bottom - top },
      onTile: svg.querySelector("rect") !== null,
      clippedBy,
    };
  });
};

/** The logo is drawn at the size the screen gives it, whole and uncut. */
export const expectLogoDrawn = (layout: LogoLayout, size: number) => {
  expect(layout.width, "the logo's width").toBeCloseTo(size, 0);
  expect(layout.height, "the logo's height").toBeCloseTo(size, 0);
  // The symbol fills its box's width; on its tile, the tile fills the box.
  expect(layout.artwork.width, "the artwork's painted width").toBeGreaterThan(size * 0.9);
  expect(layout.artwork.height, "the artwork's painted height").toBeGreaterThan(size * 0.75);
  expect(layout.clippedBy, "what cuts the logo off").toEqual([]);
};

import { type Page } from "@playwright/test";

import { expect } from "./test";

type Rgba = readonly [number, number, number, number];
type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/** What the screen gives the logo, and what its artwork paints there. */
export type LogoLayout = {
  /** The logo's box, in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** The boxes that cut the logo off: the window, or an ancestor that clips its content. */
  readonly clippedBy: readonly string[];
  /** The logo painted alone at its rendered size and the screen's pixel density. */
  readonly paint: {
    readonly width: number;
    readonly height: number;
    /** Share of the canvas in the mark's Roast #E55C0E and Ink #14110F. */
    readonly roast: number;
    readonly ink: number;
    /** Pixels at least half opaque, and those of them that are not the tile's cream. */
    readonly painted: Box | null;
    readonly mark: Box | null;
    /** The canvas corners, and points just inside the tile's rounded corners and its edges. */
    readonly corners: readonly Rgba[];
    readonly insideCorners: readonly Rgba[];
    readonly edgeMiddles: readonly Rgba[];
  };
};

/**
 * Measures the one logo on the screen and paints it, as its own SVG, into a canvas at the size
 * and pixel density it has on the screen, so that the checks read pixels rather than geometry.
 */
export const logoLayout = async (page: Page): Promise<LogoLayout> => {
  const logo = page.getByTestId("maroni-logo");
  await expect(logo, "one logo on the screen").toHaveCount(1);
  await expect(logo).toBeVisible();
  return logo.evaluate(async element => {
    const box = element.getBoundingClientRect();
    const clippedBy: string[] = [];
    const outside = (outer: { left: number; right: number; top: number; bottom: number }) =>
      box.left < outer.left - 0.5 ||
      box.right > outer.right + 0.5 ||
      box.top < outer.top - 0.5 ||
      box.bottom > outer.bottom + 0.5;
    if (outside({ left: 0, top: 0, right: innerWidth, bottom: innerHeight })) {
      clippedBy.push("the window");
    }
    for (let node = element.parentElement; node !== null; node = node.parentElement) {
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

    // The logo's own SVG, at its rendered size in device pixels; the SVG viewport cuts off
    // whatever of the artwork its viewBox leaves out, as it does on the screen.
    const width = Math.round(box.width * devicePixelRatio);
    const height = Math.round(box.height * devicePixelRatio);
    const clone = element.cloneNode(true);
    if (!(clone instanceof Element)) {
      throw new Error("The logo is an element");
    }
    for (const attribute of ["style", "class"]) {
      clone.removeAttribute(attribute);
    }
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (context === null) {
      throw new Error("A 2D canvas");
    }
    context.drawImage(image, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const at = (x: number, y: number): [number, number, number, number] => {
      const index = (Math.round(y) * width + Math.round(x)) * 4;
      return [data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0, data[index + 3] ?? 0];
    };
    // How far each channel of an opaque pixel may be from a colour of the mark to count as it.
    const tolerance = 40;
    const near = ([r, g, b, a]: readonly number[], [cr, cg, cb]: readonly number[]) =>
      (a ?? 0) > 200 &&
      Math.abs((r ?? 0) - (cr ?? 0)) <= tolerance &&
      Math.abs((g ?? 0) - (cg ?? 0)) <= tolerance &&
      Math.abs((b ?? 0) - (cb ?? 0)) <= tolerance;
    const ROAST = [0xe5, 0x5c, 0x0e];
    const INK = [0x14, 0x11, 0x0f];
    const CREAM = [0xff, 0xfa, 0xf1];
    let roast = 0;
    let ink = 0;
    let painted: { left: number; top: number; right: number; bottom: number } | null = null;
    let mark: { left: number; top: number; right: number; bottom: number } | null = null;
    const grow = (found: typeof painted, x: number, y: number) =>
      found === null
        ? { left: x, top: y, right: x, bottom: y }
        : {
            left: Math.min(found.left, x),
            top: Math.min(found.top, y),
            right: Math.max(found.right, x),
            bottom: Math.max(found.bottom, y),
          };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const pixel = at(x, y);
        if (near(pixel, ROAST)) {
          roast++;
        }
        if (near(pixel, INK)) {
          ink++;
        }
        if (pixel[3] >= 128) {
          painted = grow(painted, x, y);
          // Cream at any opacity, the tile's antialiased corners included, is not the symbol.
          if (!near([pixel[0], pixel[1], pixel[2], 255], CREAM)) {
            mark = grow(mark, x, y);
          }
        }
      }
    }
    const last = { x: width - 1, y: height - 1 };
    const inset = (share: number) => ({ x: last.x * share, y: last.y * share });
    const corner = inset(0.06);
    const edge = inset(0.03);
    return {
      width: box.width,
      height: box.height,
      clippedBy,
      paint: {
        width,
        height,
        roast: roast / (width * height),
        ink: ink / (width * height),
        painted,
        mark,
        corners: [at(0, 0), at(last.x, 0), at(0, last.y), at(last.x, last.y)],
        insideCorners: [
          at(corner.x, corner.y),
          at(last.x - corner.x, corner.y),
          at(corner.x, last.y - corner.y),
          at(last.x - corner.x, last.y - corner.y),
        ],
        edgeMiddles: [
          at(last.x / 2, edge.y),
          at(last.x - edge.x, last.y / 2),
          at(last.x / 2, last.y - edge.y),
          at(edge.x, last.y / 2),
        ],
      },
    };
  });
};

const isCream = ([r, g, b, a]: Rgba) =>
  a > 200 && Math.abs(r - 0xff) <= 6 && Math.abs(g - 0xfa) <= 6 && Math.abs(b - 0xf1) <= 6;

/**
 * The logo is drawn at the size the screen gives it, whole and uncut: the mark's own colours in
 * the amounts the symbol has, and either the symbol alone, kept off the edges of its box, or the
 * symbol on its cream tile, kept well inside the tile.
 */
export const expectLogoDrawn = (layout: LogoLayout, size: number, onTile: boolean) => {
  expect(layout.width, "the logo's width").toBeCloseTo(size, 0);
  expect(layout.height, "the logo's height").toBeCloseTo(size, 0);
  expect(layout.clippedBy, "what cuts the logo off").toEqual([]);

  const { paint } = layout;
  // Alone, the symbol paints about 11-12% of its box in Roast and 17-21% in Ink; on its tile,
  // about 7% and 10%. Antialiasing at small sizes takes some of each.
  expect(paint.roast, "the share of Roast #E55C0E painted").toBeGreaterThan(0.04);
  expect(paint.roast, "the share of Roast #E55C0E painted").toBeLessThan(0.3);
  expect(paint.ink, "the share of Ink #14110F painted").toBeGreaterThan(0.06);
  expect(paint.ink, "the share of Ink #14110F painted").toBeLessThan(0.4);
  expect(paint.painted, "the painted artwork").not.toBeNull();
  expect(paint.mark, "the painted symbol").not.toBeNull();
  if (paint.painted === null || paint.mark === null) {
    return;
  }
  const last = { x: paint.width - 1, y: paint.height - 1 };

  if (onTile) {
    expect(paint.insideCorners.every(isCream), "the tile's cream inside its corners").toBe(true);
    expect(paint.edgeMiddles.every(isCream), "the tile's cream along its edges").toBe(true);
    // The kit's tile keeps the symbol about an eighth of the tile in from every edge.
    const margin = 0.05 * paint.width;
    expect(paint.mark.left, "the symbol's distance from the tile's left").toBeGreaterThan(margin);
    expect(paint.mark.top, "the symbol's distance from the tile's top").toBeGreaterThan(margin);
    expect(
      last.x - paint.mark.right,
      "the symbol's distance from the tile's right"
    ).toBeGreaterThan(margin);
    expect(
      last.y - paint.mark.bottom,
      "the symbol's distance from the tile's bottom"
    ).toBeGreaterThan(margin);
    return;
  }

  expect(
    paint.corners.map(([, , , alpha]) => alpha < 16),
    "the box's corners left transparent"
  ).toEqual([true, true, true, true]);
  expect(paint.insideCorners.some(isCream), "no tile behind the symbol").toBe(false);
  // The symbol fills the box's width with its own small margin: a viewBox that cuts it off
  // paints up to the box's outermost pixels.
  expect(paint.painted.left, "the symbol off the box's left edge").toBeGreaterThanOrEqual(1);
  expect(paint.painted.top, "the symbol off the box's top edge").toBeGreaterThanOrEqual(1);
  expect(
    last.x - paint.painted.right,
    "the symbol off the box's right edge"
  ).toBeGreaterThanOrEqual(1);
  expect(
    last.y - paint.painted.bottom,
    "the symbol off the box's bottom edge"
  ).toBeGreaterThanOrEqual(1);
  expect(paint.painted.right - paint.painted.left, "the symbol's painted width").toBeGreaterThan(
    0.85 * paint.width
  );
  expect(paint.painted.bottom - paint.painted.top, "the symbol's painted height").toBeGreaterThan(
    0.7 * paint.height
  );
};

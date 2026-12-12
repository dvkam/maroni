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

/** A colour as sRGB channels from 0 to 1. */
export type Rgb = readonly [number, number, number];

// Chromium writes rgb()/rgba() with 0–255 channels, and a color-mix() as color(srgb …) with 0–1
// channels.
const parseColor = (value: string) => {
  const [r = 0, g = 0, b = 0, alpha = 1] = (value.match(/-?[\d.]+/g) ?? []).map(Number);
  const scale = value.startsWith("color(") ? 1 : 255;
  const rgb: Rgb = [r / scale, g / scale, b / scale];
  return { rgb, alpha };
};

/**
 * The colour an element shows for a property (its text colour by default), and the first opaque
 * background behind it, as the browser computed them.
 */
export const colorsOf = async (locator: Locator, property = "color") => {
  const computed = await locator.evaluate((element, colorProperty) => {
    const backgrounds: string[] = [];
    for (let node: Element | null = element; node !== null; node = node.parentElement) {
      backgrounds.push(getComputedStyle(node).backgroundColor);
    }
    return { color: getComputedStyle(element).getPropertyValue(colorProperty), backgrounds };
  }, property);
  const background =
    computed.backgrounds.map(parseColor).find(behind => behind.alpha === 1) ??
    parseColor("rgb(255, 255, 255)");
  return { color: parseColor(computed.color).rgb, background: background.rgb };
};

const linear = (channel: number) =>
  channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

const luminance = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** WCAG 2 contrast ratio of two colours. */
export const contrast = (first: Rgb, second: Rgb) => {
  const [a, b] = [luminance(first), luminance(second)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

/** How far apart two colours are in hue, in degrees of OKLCH. */
export const hueApart = (first: Rgb, second: Rgb) => {
  const hue = ([r, g, b]: Rgb) => {
    const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
    const l = Math.cbrt(0.412_221_470_8 * lr + 0.536_332_536_3 * lg + 0.051_445_992_9 * lb);
    const m = Math.cbrt(0.211_903_498_2 * lr + 0.680_699_545_1 * lg + 0.107_396_956_6 * lb);
    const s = Math.cbrt(0.088_302_461_9 * lr + 0.281_718_837_6 * lg + 0.629_978_700_5 * lb);
    const a = 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s;
    const bAxis = 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s;
    return (Math.atan2(bAxis, a) * 180) / Math.PI;
  };
  const distance = Math.abs(hue(first) - hue(second)) % 360;
  return Math.min(distance, 360 - distance);
};

/** The icon of the finding of the pre-signing check whose text matches `label`. */
export const findingIcon = (page: Page, label: RegExp) =>
  page.getByText(label).locator("xpath=ancestor::li[1]").locator("svg").first();

/** The alert the pre-signing check shows a warning or a risk in. */
export const checkAlert = (page: Page) =>
  page.getByTestId("what-changes").locator("[class*=alert]").first();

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

import { type Locator, type Page } from "@playwright/test";

import { type Shot, openState, screenshot, settle } from "../capture";
import { colorsOf, contrast, resolvedColor } from "../layout";
import { expect, test } from "../test";

// What the desktop theme of the earlier component library set and the shared layer
// (ui.module.css in packages/components) gives the desktop again, read from the computed styles
// and compared with the theme's colour variables. Where the old value missed the 3:1 a control's
// edge needs, the value is the theme's grey that meets it.
const AA_TEXT = 4.5;
const AA_NON_TEXT = 3;

const shotOf = (entry: string, state: string, size: Shot["size"]): Shot => ({
  entry,
  state,
  theme: "desktop",
  size,
});

const styleOf = async (locator: Locator, properties: readonly string[], pseudo?: string) =>
  locator.evaluate(
    (element, { names, pseudoElement }) => {
      const style = getComputedStyle(element, pseudoElement);
      return Object.fromEntries(names.map(name => [name, style.getPropertyValue(name)]));
    },
    { names: properties, pseudoElement: pseudo }
  );

const color = async (page: Page, variable: string) => resolvedColor(page, `var(${variable})`);

// The colour of an rgb() value, as sRGB channels from 0 to 1.
const rgb = (value: string) => {
  const [r = 0, g = 0, b = 0] = (value.match(/[\d.]+/g) ?? []).map(Number);
  return [r / 255, g / 255, b / 255] as const;
};

test("an outlined button has a quiet grey edge, and darkens under the pointer", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = shotOf("onboarding/steps", "record-seed-phrase", gallerySize);
  await openState(page, galleryApp, shot, ["Copy to clipboard"]);
  const copy = page.getByRole("button", { name: "Copy to clipboard", exact: true });
  await page.mouse.move(0, 0);
  await settle(page);
  await screenshot(page, { ...shot, state: "outline-buttons" });
  const resting = await styleOf(copy, ["border-top-color", "border-top-width"]);
  const edge = await colorsOf(copy, "border-top-color");

  await copy.hover();
  await settle(page);
  await screenshot(page, { ...shot, state: "outline-button-hovered" });
  const hovered = await colorsOf(copy);

  expect(resting["border-top-color"], "the outline").toBe(
    await color(page, "--maroni-color-gray-450")
  );
  expect(resting["border-top-width"]).toBe("1px");
  expect(contrast(edge.color, edge.background), "the outline on the dialog").toBeGreaterThanOrEqual(
    AA_NON_TEXT
  );
  await expect(copy).toHaveCSS("background-color", await color(page, "--maroni-color-gray-600"));
  expect(contrast(hovered.color, hovered.background), "hovered text").toBeGreaterThanOrEqual(
    AA_TEXT
  );
});

test("the account drawer's tabs are square labels over a straight underline", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = shotOf("home/accounts", "two-accounts", gallerySize);
  await openState(page, galleryApp, shot, ["Main account"]);
  await page.getByTestId("account-tile-container").first().click();
  const earn = page.getByTestId("account-card-earn-tab");
  await earn.click();
  const tokens = page.getByTestId("account-card-tokens-tab");
  await page.mouse.move(0, 0);
  await settle(page);
  await screenshot(page, { ...shot, state: "drawer-tabs" });
  const text = await styleOf(page.getByTestId("asset-panel"), ["color"]);
  const selected = await styleOf(earn, [
    "border-bottom-left-radius",
    "border-bottom-right-radius",
    "border-bottom-color",
    "border-bottom-width",
    "color",
  ]);
  const other = await styleOf(tokens, ["border-bottom-width", "border-bottom-color", "color"]);
  const label = await colorsOf(tokens);
  const boxes = await Promise.all([earn.boundingBox(), tokens.boundingBox()]);

  await tokens.hover();
  await settle(page);
  await screenshot(page, { ...shot, state: "drawer-tab-hovered" });
  const hovered = await styleOf(tokens, ["background-color", "color"]);

  expect(selected["border-bottom-left-radius"], "the selected tab's corner").toBe("0px");
  expect(selected["border-bottom-right-radius"], "the selected tab's corner").toBe("0px");
  expect(selected["border-bottom-color"]).toBe(await color(page, "--maroni-color-orange"));
  expect(selected["color"]).toBe("rgb(255, 255, 255)");

  // Every tab has the same 2px foot, so selecting one does not move the row.
  expect(other["border-bottom-width"]).toBe(selected["border-bottom-width"]);
  expect(other["border-bottom-color"]).toBe("rgba(0, 0, 0, 0)");
  expect(other["color"], "a tab that is not selected").toBe(text["color"]);
  expect(contrast(label.color, label.background), "a tab's label").toBeGreaterThanOrEqual(AA_TEXT);
  expect(boxes[0]?.height, "the selected tab is as high as the others").toBe(boxes[1]?.height);
  expect(hovered["background-color"], "a tab under the pointer").toBe("rgba(0, 0, 0, 0)");
  expect(hovered["color"]).toBe(text["color"]);
});

test("a switch that is off is a dim track under its thumb", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const settings = shotOf("settings/view", "default", gallerySize);
  await openState(page, galleryApp, settings, ["Reduce motion"]);
  const motion = page.getByRole("switch", { name: "Reduce motion" });
  await motion.scrollIntoViewIfNeeded();
  await settle(page);
  await screenshot(page, { ...settings, state: "switch-off" });
  await expect(motion).not.toBeChecked();
  const track = await styleOf(motion, ["background-color"]);
  const thumb = await styleOf(motion.locator("span").first(), ["background-color"]);
  const onCard = await colorsOf(motion.locator(".."));
  const offTrack = await color(page, "--maroni-color-gray-450");

  const derivation = shotOf("onboarding/steps", "derivation-path", gallerySize);
  await openState(page, galleryApp, derivation, ["Derivation Path"]);
  await settle(page);
  await screenshot(page, { ...derivation, state: "danger-switch-off" });
  const danger = page.getByRole("switch");
  const dangerTrack = await styleOf(danger, ["background-color"]);
  const dangerThumb = await styleOf(danger.locator("span").first(), ["background-color"]);

  expect(track["background-color"], "the track").toBe(offTrack);
  expect(
    contrast(rgb(thumb["background-color"] ?? ""), rgb(track["background-color"] ?? "")),
    "the thumb on the track"
  ).toBeGreaterThanOrEqual(AA_NON_TEXT);
  expect(
    contrast(rgb(track["background-color"] ?? ""), onCard.background),
    "the track on its card"
  ).toBeGreaterThanOrEqual(AA_NON_TEXT);
  expect(dangerTrack["background-color"], "the danger switch's track").toBe(offTrack);
  expect(dangerThumb["background-color"], "the danger switch's thumb").toBe(
    await color(page, "--maroni-color-black")
  );
});

test("a focused field's border turns a clearly visible grey", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = shotOf("onboarding/steps", "name-account", gallerySize);
  await openState(page, galleryApp, shot, ["Account name"]);
  const field = page.getByRole("textbox").first();
  const unfocused = await styleOf(field, ["border-top-color"]);
  await page.keyboard.press("Tab");
  await field.focus();
  await settle(page);
  await screenshot(page, { ...shot, state: "field-focused" });
  const focused = await styleOf(field, ["border-top-color", "background-color"]);
  // The theme's light grey, which stands 3:1 or more from the field, from what is around it and
  // from the field's resting border; the desktop theme's mid grey stood only 2:1 from the last.
  expect(focused["border-top-color"]).toBe(await color(page, "--maroni-color-gray-400"));
  const border = rgb(focused["border-top-color"] ?? "");
  const around = await colorsOf(field.locator(".."));
  for (const [what, against] of [
    ["the field", rgb(focused["background-color"] ?? "")],
    ["what is around it", around.background],
    ["its resting border", rgb(unfocused["border-top-color"] ?? "")],
  ] as const) {
    expect(contrast(border, against), `the focus border against ${what}`).toBeGreaterThanOrEqual(
      AA_NON_TEXT
    );
  }
});

test("a dialog's close button sits 10px from its corner and keeps its grey", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = shotOf("earn/notices", "delegate", gallerySize);
  await openState(page, galleryApp, shot, ["Continue"]);
  const close = page.getByRole("dialog").getByRole("button", { name: "Close", exact: true });
  await page.mouse.move(0, 0);
  await settle(page);
  await screenshot(page, { ...shot, state: "close-button" });
  const placed = await styleOf(close, ["top", "right", "border-top-left-radius", "color"]);
  expect(placed["top"]).toBe("10px");
  expect(placed["right"]).toBe("10px");
  expect(placed["border-top-left-radius"]).toBe("18px");
  expect(placed["color"]).toBe(await color(page, "--maroni-color-gray-400"));

  await close.hover();
  await settle(page);
  await expect(close).toHaveCSS("color", await color(page, "--maroni-color-gray-400"));
});

test("the steps of the onboarding notice are numbered in grey", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = shotOf("onboarding/steps", "notice", gallerySize);
  await openState(page, galleryApp, shot, ["Important Notice"]);
  await settle(page);
  await screenshot(page, { ...shot, state: "notice-numbers" });
  const marker = await styleOf(page.getByRole("listitem").first(), ["color"], "::marker");
  expect(marker["color"]).toBe(await color(page, "--maroni-color-gray-400"));
});

test("the welcome screen shows its background and the pictures of its slides", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = shotOf("welcome/screen", "default", gallerySize);
  await openState(page, galleryApp, shot, ["Welcome to Maroni"]);
  await settle(page);
  await screenshot(page, { ...shot, state: "background-pictures" });
  // The pictures the screen paints as backgrounds, and which of its slides have one.
  const { pictures, slides } = await page.evaluate(() => ({
    pictures: [...document.querySelectorAll("body *")]
      .map(element => getComputedStyle(element).backgroundImage)
      .filter(image => image.startsWith("url(")),
    slides: [...document.querySelectorAll("[data-testid^=slide-]")].map(
      element => getComputedStyle(element).backgroundImage
    ),
  }));
  // The screen's own background, and one picture for each of the three slides.
  expect(new Set(pictures).size, "the pictures painted").toBe(4);
  expect(slides.length, "the slides").toBeGreaterThanOrEqual(3);
  for (const slide of slides) {
    expect(slide, "a slide's picture").toMatch(/^url\("[^"]+"\)$/);
  }
  const loaded = await page.evaluate(
    async sources =>
      Promise.all(
        sources.map(
          async source =>
            new Promise<number>(resolve => {
              const image = new Image();
              image.addEventListener("load", () => resolve(image.naturalWidth));
              image.addEventListener("error", () => resolve(0));
              image.src = source;
            })
        )
      ),
    [...new Set(pictures.map(picture => /^url\("(.+)"\)$/.exec(picture)?.[1] ?? ""))]
  );
  for (const width of loaded) {
    expect(width, "a picture that loads").toBeGreaterThan(0);
  }
});

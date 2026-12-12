import { welcomeHeading } from "../src/app";
import { expect, test } from "../src/test";

// A phone: a mobile viewport, which follows the page's viewport tag, and touch input.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

// The headless browser does not zoom on a synthesised pinch, so the test reads what decides it on
// a phone: the viewport tag the app is served with.
test("the app lets a phone's browser zoom it", async ({ page }) => {
  await page.goto("/");
  await expect(welcomeHeading(page)).toBeVisible();

  const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
  const settings = new Map(
    (viewport ?? "").split(",").map(part => {
      const [key = "", value = ""] = part.split("=").map(text => text.trim());
      return [key, value] as const;
    })
  );
  expect(settings.get("width"), "the page is laid out at the phone's width").toBe("device-width");
  expect(settings.has("maximum-scale"), "a cap on zooming in").toBe(false);
  expect(settings.get("user-scalable"), "zooming switched off").toBeUndefined();
});

import { type Shot, openState, screenshot, settle } from "../capture";
import { colorsOf, contrast, resolvedColor } from "../layout";
import { expect, test } from "../test";

const AA_TEXT = 4.5;
const AA_NON_TEXT = 3;

for (const theme of ["light", "dark"] as const) {
  test(`the stake notice's consent panel is readable, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot: Shot = { entry: "earn/notices", state: "stake", theme, size: gallerySize };
    await openState(page, galleryApp, shot, ["I understand and accept the risks."]);
    await settle(page);
    await screenshot(page, { ...shot, state: "stake-consent" });
    const panel = page.getByText("I understand and accept the risks.");
    const text = await colorsOf(panel);
    expect(contrast(text.color, text.background), "the consent's text").toBeGreaterThanOrEqual(
      AA_TEXT
    );
    const box = await colorsOf(
      page.getByRole("checkbox", { name: "I understand and accept the risks." }),
      "border-top-color"
    );
    expect(
      contrast(box.color, text.background),
      "the checkbox on the panel"
    ).toBeGreaterThanOrEqual(AA_NON_TEXT);
  });

  test(`the beta notice of a connection request is a caution, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot: Shot = {
      entry: "wallet-connect/session-proposal",
      state: "default",
      theme,
      size: gallerySize,
    };
    await openState(page, galleryApp, shot, ["Beta version. Use with caution."]);
    await settle(page);
    await screenshot(page, { ...shot, state: "beta-notice" });
    const notice = page.getByText("Beta version. Use with caution.").locator("xpath=..");
    const warning = await resolvedColor(page, "var(--maroni-color-warning)");
    expect(
      await notice.evaluate(element => getComputedStyle(element).borderTopColor),
      "the notice's border"
    ).toBe(warning);
    expect(
      await notice.locator("svg").evaluate(element => getComputedStyle(element).color),
      "the notice's icon"
    ).toBe(warning);
    const border = await colorsOf(notice, "border-top-color");
    expect(contrast(border.color, border.background), "the border").toBeGreaterThanOrEqual(
      AA_NON_TEXT
    );
  });
}

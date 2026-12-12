import { type Page } from "@playwright/test";

import { type Shot, openState, screenshot, settle } from "../capture";
import { expectCancelBeforeAction, titleAndText } from "../confirmations";
import { expect, test } from "../test";

const confirmation = (page: Page) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Clear batch" }) });

for (const theme of ["light", "dark"] as const) {
  test(`clearing a batch asks with Cancel next to Clear batch, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot: Shot = { entry: "batch/cart", state: "one-account", theme, size: gallerySize };
    await openState(page, galleryApp, shot, ["2 operations"]);
    await page.getByRole("button", { name: "Clear all", exact: true }).click();
    await expect(confirmation(page)).toBeVisible();
    await settle(page);
    await screenshot(page, { ...shot, state: "clear-batch-confirmation" });
    const layout = await titleAndText(confirmation(page));
    expect(layout.titleAlign, "the title").toBe("center");
    expect(layout.textAligns, "the text under the title").toEqual(["center"]);
    await expectCancelBeforeAction(confirmation(page), "Clear batch");
  });

  test(`a command's question is laid out as the app's other confirmations, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    await openState(page, galleryApp, { entry: "batch/cart", state: "one-account", theme }, [
      "2 operations",
    ]);
    await page.getByRole("button", { name: "Clear all", exact: true }).click();
    await expect(confirmation(page)).toBeVisible();
    await settle(page);
    const other = await titleAndText(confirmation(page));

    const shot: Shot = {
      entry: "commands/confirmation",
      state: "send-form",
      theme,
      size: gallerySize,
    };
    await openState(page, galleryApp, shot, ["Allow this request?"]);
    await settle(page);
    await screenshot(page, { ...shot, state: "send-form-layout" });
    const command = await titleAndText(page.getByRole("dialog"));

    expect(command.titleAlign, "the question").toBe(other.titleAlign);
    expect(command.textAligns, "the text under the question").toEqual(
      command.textAligns.map(() => other.textAligns[0])
    );
    expect(command.gap, "the space between the question and the text").toBeCloseTo(other.gap, 0);
  });
}

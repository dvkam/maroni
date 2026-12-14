import { importSeedPhrase, lockScreenHeading, signedInLayout, unlock } from "../src/app";
import { expect, test } from "../src/test";

for (const failure of ["quota", "dropped"] as const) {
  test(`account save survives ${failure} failure and retry`, async ({ page }, testInfo) => {
    await page.addInitScript(mode => {
      Reflect.set(window, "failAccountWrites", true);
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (
          this === localStorage &&
          key === "maroni:persist:v1:accounts" &&
          Reflect.get(window, "failAccountWrites") === true
        ) {
          if (mode === "quota") {
            throw new DOMException("Synthetic quota failure", "QuotaExceededError");
          }
          return;
        }
        original.call(this, key, value);
      };
    }, failure);
    const warning = page.getByRole("dialog").filter({ hasText: "Account not saved" });
    await importSeedPhrase(page, {
      afterAccountSubmit: async () => {
        if (failure === "dropped") {
          await page.setViewportSize({ width: 390, height: 844 });
        }
        await expect(warning).toBeVisible();
        await expect
          .poll(async () => page.evaluate(() => localStorage.getItem("maroni:persist:v1:accounts")))
          .toBeNull();
        await page.keyboard.press("Escape");
        await expect(warning).toBeVisible();
        await page.mouse.click(1, 1);
        await expect(warning).toBeVisible();
        await warning.getByRole("button", { name: "Retry saving account" }).click();
        await expect(warning.getByRole("button", { name: "Retry saving account" })).toBeEnabled();
        await expect(warning).toBeVisible();
        const bounds = await warning
          .getByRole("button", { name: "Retry saving account" })
          .boundingBox();
        expect(bounds).not.toBeNull();
        expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(
          page.viewportSize()?.width ?? 0
        );
        await page.screenshot({ path: testInfo.outputPath("account-not-saved.png") });
        await page.evaluate(() => Reflect.set(window, "failAccountWrites", false));
        await warning.getByRole("button", { name: "Retry saving account" }).click();
        await expect(warning).toBeHidden();
      },
    });
    await expect(signedInLayout(page)).toBeVisible();
    await expect
      .poll(async () => page.evaluate(() => localStorage.getItem("maroni:persist:v1:accounts")))
      .not.toBeNull();
    const fresh = await page.context().newPage();
    await fresh.goto("/");
    await expect(lockScreenHeading(fresh)).toBeVisible();
    await unlock(fresh);
    await expect(signedInLayout(fresh)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("account-saved.png") });
  });
}

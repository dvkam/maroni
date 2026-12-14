import { type Page } from "@playwright/test";

import {
  importSeedPhrase,
  lockScreenHeading,
  notifications,
  signedInLayout,
  unlock,
} from "../src/app";
import { catalogControl } from "../src/maroniApi";
import { expect, test } from "../src/test";
import { PASSWORD, SEED_PHRASE } from "../src/wallet";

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

const accountSaveWarning = (tab: Page) =>
  tab.getByRole("dialog").filter({ hasText: "Account not saved" });

const prepareSeedImport = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "I already have a wallet", exact: true }).click();
  await (await catalogControl(page, "Show seed phrase form")).click();
  for (const [index, word] of SEED_PHRASE.split(" ").entries()) {
    await page.getByRole("textbox", { name: `word #${index + 1}`, exact: true }).fill(word);
  }
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByLabel("Set password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password", { exact: true }).fill(PASSWORD);
};

const blockAccounts = async (page: Page) =>
  page.addInitScript(() => {
    Reflect.set(window, "failAccountWrites", true);
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (
        this === localStorage &&
        key === "maroni:persist:v1:accounts" &&
        Reflect.get(window, "failAccountWrites") === true
      ) {
        throw new DOMException("Synthetic quota failure", "QuotaExceededError");
      }
      original.call(this, key, value);
    };
  });

test("a second first-save tab recovers the shared wrapper discarded by its creator", async ({
  page,
}) => {
  const second = await page.context().newPage();
  await blockAccounts(page);
  await blockAccounts(second);
  await prepareSeedImport(page);
  await prepareSeedImport(second);
  await page.getByRole("button", { name: "Import wallet", exact: true }).click();
  await expect(accountSaveWarning(page)).toBeVisible();
  const wrapper = await page.evaluate(() => localStorage.getItem("maroni:nonce:v1"));
  expect(wrapper).not.toBeNull();
  await second.getByRole("button", { name: "Import wallet", exact: true }).click();
  await expect(accountSaveWarning(second)).toBeVisible();
  expect(await second.evaluate(() => localStorage.getItem("maroni:nonce:v1"))).toBe(wrapper);

  await accountSaveWarning(page)
    .getByRole("button", { name: "Leave without saving", exact: true })
    .click();
  await accountSaveWarning(page)
    .getByRole("button", { name: "Reload without saving", exact: true })
    .click();
  await expect
    .poll(async () => second.evaluate(() => localStorage.getItem("maroni:nonce:v1")))
    .toBeNull();
  await accountSaveWarning(second).getByRole("button", { name: "Retry saving account" }).click();
  await expect(
    accountSaveWarning(second).getByRole("button", { name: "Retry saving account" })
  ).toBeEnabled();
  await expect(accountSaveWarning(second)).toBeVisible();
  expect(await second.evaluate(() => localStorage.getItem("maroni:nonce:v1"))).toBe(wrapper);
  expect(
    await second.evaluate(() => localStorage.getItem("maroni:persist:v1:accounts"))
  ).toBeNull();

  await second.evaluate(() => Reflect.set(window, "failAccountWrites", false));
  await accountSaveWarning(second).getByRole("button", { name: "Retry saving account" }).click();
  await expect(accountSaveWarning(second)).toBeHidden();
  await expect(signedInLayout(second)).toBeVisible();
  const tips = second.getByRole("dialog").filter({ hasText: "Browser extension security tips" });
  await tips.getByRole("checkbox", { name: "I understand and accept the risks." }).check();
  await tips.getByRole("button", { name: "Continue", exact: true }).click();
  const fresh = await page.context().newPage();
  await fresh.goto("/");
  await expect(lockScreenHeading(fresh)).toBeVisible();
  await unlock(fresh);
  await expect(signedInLayout(fresh)).toBeVisible();
});

test("a silently dropped initial wrapper cannot finish an import", async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (
        this === localStorage &&
        key === "maroni:nonce:v1" &&
        Reflect.get(window, "allowWrapperWrites") !== true
      ) {
        return;
      }
      original.call(this, key, value);
    };
  });
  await importSeedPhrase(page, {
    afterAccountSubmit: async () => {
      await expect(
        notifications(page).getByText(
          "The wallet could not be saved. Allow this browser to store data and retry.",
          { exact: true }
        )
      ).toBeVisible();
      await expect(signedInLayout(page)).toBeHidden();
      expect(
        await page.evaluate(() => [
          localStorage.getItem("maroni:nonce:v1"),
          localStorage.getItem("maroni:persist:v1:accounts"),
          sessionStorage.getItem("user_requirements_nonce"),
        ])
      ).toEqual([null, null, null]);
      await page.evaluate(() => Reflect.set(window, "allowWrapperWrites", true));
      await page.getByRole("button", { name: "Import wallet", exact: true }).click();
    },
  });
  const fresh = await page.context().newPage();
  await fresh.goto("/");
  await unlock(fresh);
  await expect(signedInLayout(fresh)).toBeVisible();
});

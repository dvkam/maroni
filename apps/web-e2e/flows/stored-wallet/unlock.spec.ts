import { type Page } from "@playwright/test";
import { formatPkh } from "@maroni/tezos";

import {
  expectWalletStored,
  hasFocusWithin,
  lockScreenHeading,
  lockScreenReason,
  readCachedQueryRecords,
  signedInLayout,
  unlock,
} from "../../src/app";
import { expectFullyCataloged } from "../../src/maroniApi";
import { expect, test } from "../../src/test";
import { FIRST_ACCOUNT, FIRST_ACCOUNT_BALANCE } from "../../src/wallet";

// The imported account and its balance from the answered TzKT account row.
const expectFirstAccount = async (page: Page) => {
  const layout = signedInLayout(page);
  await expect(layout.getByRole("button", { name: "Copy Address" })).toHaveText(
    formatPkh(FIRST_ACCOUNT)
  );
  await expect(layout.getByTestId("tez-balance")).toHaveText("1,234.567891 XTZ");
};

const openMenu = async (page: Page) => {
  await signedInLayout(page).getByRole("button", { name: "Open menu" }).click();
};

test("the right password opens the stored wallet in a new tab", async ({ page }) => {
  await page.goto("/");
  await expect(lockScreenHeading(page)).toBeVisible();

  await unlock(page);

  await expectFirstAccount(page);

  // The balance just shown is cached in IndexedDB, encrypted: its record shows neither the
  // address nor the balance.
  await expect
    .poll(async () => readCachedQueryRecords(page), { message: "the query cache is written" })
    .toHaveLength(1);
  const [record = ""] = await readCachedQueryRecords(page);
  expect(record).toMatch(
    /^\{"v":1,"alg":"hkdf-aes-gcm","salt":"[^"]+","iv":"[^"]+","ct":"[^"]+"\}$/
  );
  expect(record).not.toContain(FIRST_ACCOUNT);
  expect(record).not.toContain(String(FIRST_ACCOUNT_BALANCE));
});

test("a reload stays unlocked and a new tab asks for the password", async ({ context, page }) => {
  await page.goto("/");
  await unlock(page);

  await page.reload();
  await expect(signedInLayout(page)).toBeVisible();
  await expectFirstAccount(page);

  // The key of an unlocked tab is in its sessionStorage: a new tab asks for the password, also
  // while another tab is unlocked and in use. Only the time of the last use is shared.
  const otherTab = await context.newPage();
  await otherTab.goto("/");
  await expect(lockScreenHeading(otherTab)).toBeVisible();
  await expect(signedInLayout(page)).toBeVisible();
});

test("Lock Maroni in the menu locks the tab, also after a reload", async ({ page }) => {
  await page.goto("/");
  await unlock(page);

  await openMenu(page);
  await page.getByRole("button", { name: "Lock Maroni", exact: true }).click();
  await expect(lockScreenHeading(page)).toBeVisible();

  await page.reload();
  await expect(lockScreenHeading(page)).toBeVisible();
  // Locking keeps the wallet; only the tab's session is gone.
  await expectWalletStored(page);
});

test("Lock Maroni locks every tab, and the other tabs say so", async ({ context, page }) => {
  const tabA = page;
  await tabA.goto("/");
  await unlock(tabA);
  const tabB = await context.newPage();
  await tabB.goto("/");
  await unlock(tabB);

  await openMenu(tabA);
  await tabA.getByRole("button", { name: "Lock Maroni", exact: true }).click();

  await expect(lockScreenHeading(tabA)).toBeVisible();
  await expect(lockScreenReason(tabA)).toHaveText("You need to sign back in to use your wallet.");
  await expect(lockScreenHeading(tabB)).toBeVisible();
  await expect(lockScreenReason(tabB)).toHaveText("Maroni was locked in another tab.");
  await expectFullyCataloged(tabB, "lock screen after Lock Maroni in another tab");

  // Unlocking again opens only the tab it is done in.
  await unlock(tabA);
  await tabB.reload();
  await expect(lockScreenHeading(tabB)).toBeVisible();
  await expectWalletStored(tabB);
});

// The sign-out spec covers this confirmation in a tab where the security tips, a modal of their
// own, were open before. Here no other dialog has been opened in the tab.
test("Sign Out in the menu after unlocking opens its confirmation on top", async ({ page }) => {
  await page.goto("/");
  await unlock(page);

  await openMenu(page);
  const signOut = page.getByRole("button", { name: "Sign Out", exact: true });
  const menu = page.getByRole("dialog").filter({ has: signOut });
  await signOut.click();

  const confirmation = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Log out" }) });
  await expect(confirmation).toBeVisible();
  await expect(menu).toBeHidden();
  await expect.poll(async () => hasFocusWithin(confirmation)).toBe(true);
  // A trial click runs every check of a real click, including that the button itself is what
  // receives a click at its position, without signing out.
  await confirmation.getByRole("button", { name: "Log out", exact: true }).click({ trial: true });

  await page.keyboard.press("Escape");
  await expect(confirmation).toBeHidden();
  await expect(signOut).toBeFocused();
  await expectWalletStored(page);
});

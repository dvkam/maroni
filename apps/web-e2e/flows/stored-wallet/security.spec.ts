import { signedInLayout, unlock } from "../../src/app";
import { expectFullyCataloged } from "../../src/maroniApi";
import { expect, test } from "../../src/test";

test("Security in the menu says how this browser keeps the wallet", async ({ page }) => {
  await page.goto("/");
  await unlock(page);

  await signedInLayout(page).getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("button", { name: "Security", exact: true }).click();

  const panel = page.getByTestId("security-panel");
  await expect(
    panel.getByRole("heading", { name: "How your wallet is stored in this browser" })
  ).toBeVisible();
  // The unlock that opened the tab set the count back to zero.
  await expect(page.getByTestId("password-attempts")).toHaveText("No failed attempts");
  await expect(panel.getByRole("button", { name: "Lock Maroni", exact: true })).toBeVisible();
  await expectFullyCataloged(page, "security");
});

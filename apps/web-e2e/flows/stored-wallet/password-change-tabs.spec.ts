import { type Page } from "@playwright/test";

import {
  lockScreenHeading,
  notifications,
  openSendForm,
  prepareSend,
  signPage,
  signedInLayout,
  submitPassword,
  unlock,
  unlockError,
} from "../../src/app";
import { MAINNET_RPC_HOST } from "../../src/mainnet";
import { nodePreparingTransfers } from "../../src/mainnetNode";
import { expectFullyCataloged } from "../../src/maroniApi";
import { expect, test } from "../../src/test";
import { PASSWORD, RECIPIENT } from "../../src/wallet";

// Another password that passes the strength check of the password form.
const NEW_PASSWORD = "Zxcvb456456!45asdf";

// The message of a wrong password that starts no wait (WrongPasswordError in
// packages/crypto/src/vault/attemptLimiter.ts).
const WRONG_PASSWORD_MESSAGE = "Wrong password.";

const LOCKED_BY_PASSWORD_CHANGE =
  "Your password was changed in another tab. Unlock with your new password.";

// The encrypted seed phrases in the stored accounts record, which the lock screen and every tab
// read (packages/state/src/persistence/webLayout.ts).
const storedSeedPhrases = async (page: Page) =>
  page.evaluate(() => {
    const record: unknown = JSON.parse(
      localStorage.getItem("maroni:persist:v1:accounts") ?? "null"
    );
    return typeof record === "object" && record !== null && "seedPhrases" in record
      ? record.seedPhrases
      : null;
  });

const storedAccountsRecord = async (page: Page) =>
  page.evaluate(() => localStorage.getItem("maroni:persist:v1:accounts"));

const changePassword = async (page: Page) => {
  await signedInLayout(page).getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("button", { name: "Password", exact: true }).click();
  await page.getByLabel("Current password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel("Confirm password", { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Update password", exact: true }).click();
  await expect(notifications(page)).toContainText("Password updated");
};

const renameAccount = async (page: Page, name: string) => {
  await signedInLayout(page).getByRole("button", { name: "Account Selector" }).click();
  await page.getByRole("button", { name: "Account actions" }).first().click();
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await page.getByLabel("Account name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await expect(notifications(page)).toContainText("Account name successfully updated");
};

test("a password change in one tab locks the other, which then opens with the new password only", async ({
  context,
  page,
  network,
}) => {
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers());
  // Tab A is about to sign a transfer when the password changes in tab B.
  const tabA = page;
  await tabA.goto("/");
  await unlock(tabA);
  await openSendForm(tabA);
  await prepareSend(tabA, { amount: "1", recipient: RECIPIENT });
  const tabB = await context.newPage();
  await tabB.goto("/");
  await unlock(tabB);
  const beforeChange = await storedSeedPhrases(tabB);

  await changePassword(tabB);
  const afterChange = await storedSeedPhrases(tabB);
  expect(afterChange).not.toBe(beforeChange);

  // Tab A locks itself and says why; its sign page is gone with the old copy of the seed phrase.
  await expect(lockScreenHeading(tabA)).toBeVisible();
  await expect(tabA.getByTestId("lock-screen-reason")).toHaveText(LOCKED_BY_PASSWORD_CHANGE);
  await expect(signPage(tabA)).toBeHidden();
  await expectFullyCataloged(tabA, "lock screen after a password change in another tab");
  expect(await storedSeedPhrases(tabA)).toBe(afterChange);

  await submitPassword(tabA, PASSWORD);
  await expect(unlockError(tabA)).toHaveText(WRONG_PASSWORD_MESSAGE);
  await submitPassword(tabA, NEW_PASSWORD);
  await expect(signedInLayout(tabA)).toBeVisible();

  // A change of tab A's accounts is written, and the new password stays.
  const beforeRename = await storedAccountsRecord(tabA);
  await renameAccount(tabA, "Renamed in tab A");
  await expect.poll(async () => storedAccountsRecord(tabA)).not.toBe(beforeRename);
  expect(await storedSeedPhrases(tabA)).toBe(afterChange);
  await expect(signedInLayout(tabB)).toBeVisible();

  // A new tab opens with the new password and not with the old one.
  const tabC = await context.newPage();
  await tabC.goto("/");
  await expect(tabC.getByTestId("lock-screen-reason")).toHaveText(
    "You need to sign back in to use your wallet."
  );
  await submitPassword(tabC, PASSWORD);
  await expect(unlockError(tabC)).toHaveText(WRONG_PASSWORD_MESSAGE);
  await submitPassword(tabC, NEW_PASSWORD);
  await expect(signedInLayout(tabC)).toBeVisible();
});

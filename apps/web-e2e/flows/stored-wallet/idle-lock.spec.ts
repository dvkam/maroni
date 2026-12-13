import { type Page } from "@playwright/test";

import { lockScreenHeading, lockScreenReason, signedInLayout, unlock } from "../../src/app";
import { expectFullyCataloged } from "../../src/maroniApi";
import { expect, test } from "../../src/test";

// Maroni locks every tab after 15 minutes without use in any of them
// (packages/state/src/session/idleLock.ts, apps/web/src/utils/sessionExpiry.ts). The tabs of a
// context share one clock, which the tests move.

const IDLE_LINE = "Maroni locked after 15 minutes without use.";
const LOCKED_ELSEWHERE_LINE = "Maroni was locked in another tab.";
const DEFAULT_LINE = "You need to sign back in to use your wallet.";

const openMenu = async (page: Page) => {
  await signedInLayout(page).getByRole("button", { name: "Open menu" }).click();
};

test("use in one tab keeps every tab open, and 15 minutes without use lock them all", async ({
  context,
  page,
}) => {
  await context.clock.install();
  const tabA = page;
  await tabA.goto("/");
  await unlock(tabA);
  const tabB = await context.newPage();
  await tabB.goto("/");
  await unlock(tabB);

  await test.step("a key press in tab A at minute 10 keeps tab B open at minute 16", async () => {
    await context.clock.fastForward("10:00");
    // A trusted key press, which counts as use. `fill()` sends no key events; its `input` event
    // would count too, but this test relies on the key press.
    await tabA.keyboard.press("Shift");
    await context.clock.fastForward("06:00");
    await expect(signedInLayout(tabB)).toBeVisible();
    await expect(signedInLayout(tabA)).toBeVisible();
  });

  await test.step("15 minutes without use lock both tabs, which say why", async () => {
    await context.clock.fastForward("15:00");
    for (const tab of [tabA, tabB]) {
      await expect(lockScreenHeading(tab)).toBeVisible();
      await expect(lockScreenReason(tab)).toHaveText(IDLE_LINE);
    }
    await expectFullyCataloged(tabA, "lock screen after 15 minutes without use");
  });

  await test.step("a reload stays locked, and says it only once", async () => {
    await tabA.reload();
    await expect(lockScreenHeading(tabA)).toBeVisible();
    await expect(lockScreenReason(tabA)).toHaveText(DEFAULT_LINE);
  });
});

test("a tab that was frozen while Maroni was locked and unlocked again elsewhere stays locked", async ({
  context,
  page,
}) => {
  const tabA = page;
  await tabA.goto("/");
  await unlock(tabA);
  const tabB = await context.newPage();
  await tabB.goto("/");
  await unlock(tabB);

  // As a browser freezes a tab in the background: it runs nothing until it is resumed.
  const cdp = await context.newCDPSession(tabB);
  await cdp.send("Page.setWebLifecycleState", { state: "frozen" });

  await openMenu(tabA);
  await tabA.getByRole("button", { name: "Lock Maroni", exact: true }).click();
  await expect(lockScreenHeading(tabA)).toBeVisible();
  await unlock(tabA);

  await cdp.send("Page.setWebLifecycleState", { state: "active" });
  await expect(lockScreenHeading(tabB)).toBeVisible();
  await expect(lockScreenReason(tabB)).toHaveText(LOCKED_ELSEWHERE_LINE);
  // The tab unlocked again stays open.
  await expect(signedInLayout(tabA)).toBeVisible();
  await cdp.detach();
});

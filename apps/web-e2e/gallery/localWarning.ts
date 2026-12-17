import { type Page, type TestInfo } from "@playwright/test";

import { type GalleryApp } from "./apps";
import { openState } from "./capture";
import { expect } from "./test";

/** Keeps the node pending while the actual sign page exposes and gates a local risk. */
export const checkPendingLocalRisk = async (
  page: Page,
  galleryApp: GalleryApp,
  testInfo: TestInfo
) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => {
    release = resolve;
  });
  let simulations = 0;
  await page.route("**/chains/main/blocks/head/helpers/scripts/simulate_operation", async route => {
    simulations += 1;
    await held;
    await route.fallback();
  });
  try {
    await openState(
      page,
      galleryApp,
      {
        entry: "signing-checks/operation",
        state: "gated",
        theme: galleryApp.name === "web" ? "light" : "desktop",
      },
      ["Signing this is not recommended", "Previewing balance changes"]
    );
    await page.getByLabel("Password", { exact: true }).fill("123123123");
    const sign = page.getByRole("button", { name: /Confirm transaction/i });
    const acknowledgement = page.getByRole("checkbox", {
      name: "I verified the risk and want to sign",
    });
    await expect(sign).toBeDisabled();
    await expect(acknowledgement).not.toBeChecked();
    await expect.poll(() => simulations).toBe(1);
    await page.screenshot({ path: testInfo.outputPath("local-risk-pending.png"), fullPage: true });
    await acknowledgement.check();
    await expect(sign).toBeEnabled();
    release();
    await expect(page.getByText("Previewing balance changes", { exact: true })).toHaveCount(0);
    await expect(acknowledgement).toBeChecked();
    await expect(sign).toBeEnabled();
    await expect.poll(() => simulations).toBe(1);
    await acknowledgement.uncheck();
    await expect(sign).toBeDisabled();
  } finally {
    release();
  }
};

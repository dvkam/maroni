import { openState } from "../capture";
import { expect, test } from "../test";

// A short Electron window must still allow the last operation and password to be reviewed.
test("reviews a long batch and reaches its signing controls in a short window", async ({
  page,
  galleryApp,
}, testInfo) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await openState(
    page,
    galleryApp,
    { entry: "batch/review", state: "long-batch", theme: "desktop" },
    ["Submit Batch"]
  );
  const operations = page.getByRole("list", { name: "Operations, in this order" });
  const rows = operations.getByRole("listitem");
  await expect(rows).toHaveCount(30);
  await expect(rows.first()).toHaveText(/^Send 1\.000000 XTZ to tz[123][A-Za-z0-9]{33}$/);
  await expect(rows.last()).toHaveText(/^Send 30\.000000 XTZ to tz[123][A-Za-z0-9]{33}$/);
  expect(await operations.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(
    true
  );
  await operations.focus();
  await page.keyboard.press("End");
  await expect
    .poll(async () => operations.evaluate(element => element.scrollTop))
    .toBeGreaterThan(0);
  await rows.last().scrollIntoViewIfNeeded();
  await expect(rows.last()).toBeInViewport();
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("123123123");
  const sign = page.getByRole("button", { name: "Submit Batch", exact: true });
  await sign.scrollIntoViewIfNeeded();
  await expect(sign).toBeInViewport();
  await expect(sign).toBeEnabled();
  await page.screenshot({
    path: testInfo.outputPath("batch-review-short-window.png"),
    fullPage: true,
  });
});

test("distinguishes a multisig sender from its signer", async ({ page, galleryApp }) => {
  await openState(
    page,
    galleryApp,
    { entry: "batch/review", state: "proposal", theme: "desktop" },
    ["Signed by", "Propose Batch"]
  );
  const tiles = page.getByTestId("address-tile");
  await expect(tiles.nth(0)).toContainText("Multisig Account 0");
  await expect(tiles.nth(1)).toContainText("Main account");
  await expect(
    page.getByRole("list", { name: "Operations, in this order" }).getByRole("listitem")
  ).toHaveCount(3);
  await expect(page.getByTestId("sign-network")).toContainText("Mainnet");
});

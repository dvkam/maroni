import { type Page } from "@playwright/test";

import { openState, record, screenshot } from "../capture";
import { expect, test } from "../test";
import { catalogControl } from "../../src/maroniApi";
import { MAINNET_RPC_HOST, MAINNET_TZKT_HOST, tzktFirstAccountRevealed } from "../../src/mainnet";
import { type Responder, json } from "../../src/network";

const ENTRY = "batch/page";
const SIMULATION = "/chains/main/blocks/head/helpers/scripts/simulate_operation";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const rows = (page: Page) => page.getByTestId("operation-description");

// The first two items are undone, the third fails, the rest do not run.
const statusOf = (index: number) =>
  index < 2 ? "backtracked" : index === 2 ? "failed" : "skipped";

const parse = (body: string | undefined): unknown =>
  body === undefined ? undefined : JSON.parse(body);

// How the node answers a batch whose third item cannot be paid for: the items before it are
// undone and the ones after it are not run. A batch of fewer items goes through, so a search for
// the failing item that simulates the first items alone finds the third.
const nodeRefusingTheThird: Responder = (url, request, body) => {
  if (request.method() !== "POST" || url.pathname !== SIMULATION) {
    return undefined;
  }
  const simulated = parse(body);
  const operation =
    typeof simulated === "object" && simulated !== null && "operation" in simulated
      ? simulated.operation
      : undefined;
  const contents =
    typeof operation === "object" && operation !== null && "contents" in operation
      ? operation.contents
      : undefined;
  if (!Array.isArray(contents) || contents.length < 3) {
    return undefined;
  }
  return json("gallery: the node refuses the third operation", {
    contents: contents.map((content: unknown, index) => ({
      ...(typeof content === "object" && content !== null ? content : {}),
      metadata: {
        operation_result: {
          status: statusOf(index),
          ...(index === 2
            ? { errors: [{ kind: "temporary", id: "proto.alpha.contract.balance_too_low" }] }
            : { consumed_milligas: "100000" }),
        },
      },
    })),
  });
};

test("Check says what the node says about the batch, and Submit Batch opens the sign page", async ({
  page,
  network,
  galleryApp,
  gallerySize,
}) => {
  const shot = {
    entry: ENTRY,
    state: "three-transfers",
    theme: "desktop",
    size: gallerySize,
  } as const;
  await openState(page, galleryApp, shot, ["3 operations"]);
  await button(page, "Check").click();
  await expect(page.getByText("The batch would go through")).toBeVisible();
  await expect(page.getByText(/^Total fee: /)).toBeVisible();
  await screenshot(page, { ...shot, state: "check-passed" });

  await button(page, "Submit Batch").click();
  await expect(page.getByTestId("sign-network")).toHaveText("Network:Mainnet");
  await screenshot(page, { ...shot, state: "sign-page" });

  network.answer(MAINNET_TZKT_HOST, tzktFirstAccountRevealed);
  network.answer(MAINNET_RPC_HOST, nodeRefusingTheThird);
  await openState(page, galleryApp, shot, ["3 operations"]);
  await button(page, "Check").click();
  await expect(page.getByText("Operation 3 would fail")).toBeVisible();
  await expect(page.getByTestId("operation").nth(2)).toHaveAttribute("data-failing", "");
  await screenshot(page, { ...shot, state: "third-would-fail" });

  // The node cannot be reached: the check blames no row.
  await page.route(`**${SIMULATION}`, async route =>
    route.fulfill({
      status: 503,
      headers: { "Access-Control-Allow-Origin": "*" },
      body: "Service Unavailable",
    })
  );
  await openState(page, galleryApp, shot, ["3 operations"]);
  await button(page, "Check").click();
  await expect(page.getByText("This is not caused by one operation.")).toBeVisible();
  await screenshot(page, { ...shot, state: "node-unreachable" });
  await page.unrouteAll({ behavior: "wait" });
});

test("Clear all asks before it empties the account's batch", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = {
    entry: ENTRY,
    state: "three-transfers",
    theme: "desktop",
    size: gallerySize,
  } as const;
  await openState(page, galleryApp, shot, ["3 operations"]);
  await button(page, "Clear batch").click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText(/Remove all 3 operations that Main account has queued/)
  ).toBeVisible();
  await screenshot(page, { ...shot, state: "clear-confirmation" });
  await dialog.getByRole("button", { name: "Clear batch", exact: true }).click();
  await expect(page.getByText("Your batch is empty")).toBeVisible();
});

test("the side menu shows the count of queued operations, expanded and collapsed", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  for (const [state, label] of [
    ["empty", "Batch, empty"],
    ["count-1", "Batch, 1 operation"],
    ["count-4", "Batch, 4 operations"],
    ["count-120", "Batch, 120 operations"],
  ] as const) {
    const shot = { entry: ENTRY, state, theme: "desktop", size: gallerySize } as const;
    await openState(page, galleryApp, shot, [label]);
    // The toggle has no role or name of its own; the catalog names it.
    await (await catalogControl(page, "Toggle side menu")).click();
    await expect(page.getByTestId("side-navbar-collapsed")).toBeVisible();
    await expect(page.getByLabel(label, { exact: true })).toBeVisible();
    if (state === "count-120") {
      await expect(page.getByTestId("batch-count")).toHaveText("99+");
    }
    await screenshot(page, { ...shot, state: `${state}-menu-collapsed` });
  }
});

test("a row moves up with the keyboard and keeps the focus", async ({
  browser,
  galleryApp,
  gallerySize,
}, testInfo) => {
  const shot = {
    entry: ENTRY,
    state: "move-with-the-keyboard",
    theme: "desktop",
    size: gallerySize,
  } as const;
  await record(browser, testInfo, galleryApp, shot, async page => {
    await openState(page, galleryApp, { ...shot, state: "three-transfers" }, ["3 operations"]);
    const before = await rows(page).allTextContents();
    await button(page, "Move operation 3 up").focus();
    await page.keyboard.press("Enter");
    await expect(rows(page)).toHaveText([before[0] ?? "", before[2] ?? "", before[1] ?? ""]);
    await expect(button(page, "Move operation 2 up")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(button(page, "Move operation 1 down")).toBeFocused();
  });
});

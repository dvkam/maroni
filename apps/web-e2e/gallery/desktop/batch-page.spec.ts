import { type Page } from "@playwright/test";

import { openState, record, screenshot, settle } from "../capture";
import { resolvedColor, sidewaysScrollers, unreadableText } from "../layout";
import { expect, test } from "../test";
import { catalogControl, expectFullyCataloged } from "../../src/maroniApi";
import { MAINNET_RPC_HOST, MAINNET_TZKT_HOST, tzktFirstAccountRevealed } from "../../src/mainnet";
import { type Responder, json } from "../../src/network";
import { NEXT_ACCOUNT, RECIPIENT } from "../../src/wallet";

const ENTRY = "batch/page";
const SIMULATION = "/chains/main/blocks/head/helpers/scripts/simulate_operation";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialogNamed = (page: Page, heading: string) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: heading }) });
const csv = (content: string, name = "payroll.csv") => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(content),
});

test("a row is edited where it is: errors stand next to their field, Enter saves and Escape cancels", async ({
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

  await button(page, "Edit operation 2").click();
  const form = page.getByRole("form", { name: "Edit operation 2" });
  const amount = form.getByLabel("Amount");
  await expect(amount).toBeFocused();
  await expect(button(page, "Submit Batch")).toBeDisabled();
  await expectFullyCataloged(page, "batch page with a row being edited");
  await screenshot(page, { ...shot, state: "editing-a-row" });

  await amount.fill("2.1234567");
  await form.getByLabel("To").fill("nobody");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form.getByText("Please enter a value with up to 6 decimal places")).toBeVisible();
  await expect(form.getByText("Invalid address or contact name")).toBeVisible();
  await screenshot(page, { ...shot, state: "edit-problems" });

  await amount.fill("2.5");
  await form.getByLabel("To").fill("Savings");
  await form.getByLabel("To").press("Enter");
  await expect(page.getByTestId("operation-description").nth(1)).toHaveText(
    "Send 2.500000 XTZ to Savings"
  );
  await expect(button(page, "Edit operation 2")).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(form).toBeHidden();
  await expect(button(page, "Edit operation 2")).toBeFocused();
  await screenshot(page, { ...shot, state: "row-edited" });
});

test("the CSV dialog says which rows of a file fail and why, and adds a good file whole", async ({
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
  await button(page, "Import CSV file").click();
  const dialog = dialogNamed(page, "Import CSV file");
  // The sender field's input is named by its field, not by its "From" label. A known name is
  // taken as soon as it is typed, and the field shows the account instead.
  await dialog.getByPlaceholder("Enter address or contact name").fill("Main account");
  await expect(dialog.getByTestId(/^selected-address-tile-/)).toBeVisible();
  const input = dialog.getByLabel("CSV file");

  await input.setInputFiles(csv(`${RECIPIENT},1\n${RECIPIENT},-2\n${NEXT_ACCOUNT},1,KT1\n`));
  await button(page, "Import").click();
  const problem = dialog.getByTestId("import-problem");
  await expect(problem).toContainText("Nothing was added. Fix these 2 rows");
  await expect(problem.getByRole("listitem")).toHaveText([
    "Row 2: Invalid csv value: amount",
    "Row 3: Invalid csv value: contract address",
  ]);
  await expectFullyCataloged(page, "import CSV file");
  await screenshot(page, { ...shot, state: "import-row-errors" });

  await input.setInputFiles(csv(`${RECIPIENT},1\n`.repeat(201)));
  await button(page, "Import").click();
  await expect(problem).toContainText("This file has 201 transfers.");
  await screenshot(page, { ...shot, state: "import-too-many-rows" });

  await input.setInputFiles(csv(`to,amount\n${RECIPIENT},7\n${NEXT_ACCOUNT},8\n`));
  await button(page, "Import").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("5 operations")).toBeVisible();
});

test("templates are saved, loaded into a chosen account, refused, renamed and deleted", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = { entry: ENTRY, state: "templates", theme: "desktop", size: gallerySize } as const;
  await openState(page, galleryApp, shot, ["3 operations", "Mint and pay"]);
  const templates = page.getByRole("region", { name: "Templates" });

  await button(page, "Save as template").click();
  const save = dialogNamed(page, "Save as template");
  await expect(
    save.getByText(
      "The template keeps these recipients and amounts, unencrypted, with your wallet on this computer."
    )
  ).toBeVisible();
  await expect(save.getByLabel("Name")).toBeFocused();
  await page.keyboard.type("Rent");
  await page.keyboard.press("Enter");
  await expect(save.getByText("There is already a template named “Rent”.")).toBeVisible();
  await screenshot(page, { ...shot, state: "save-template-name-taken" });
  await save.getByLabel("Name").fill("Three transfers");
  await save.getByLabel("Name").press("Enter");
  await expect(save).toBeHidden();
  await expect(templates.getByText("Three transfers", { exact: true })).toBeVisible();

  await button(page, "Load template Mint and pay").click();
  const load = dialogNamed(page, "Load template Mint and pay");
  await expect(load.getByLabel("Account")).toBeFocused();
  await button(page, "Load").click();
  await expect(load.getByRole("alert")).toContainText(
    "This template has a contract call or a contract origination"
  );
  await expectFullyCataloged(page, "load template");
  await screenshot(page, { ...shot, state: "load-refused" });
  await page.keyboard.press("Escape");
  await expect(load).toBeHidden();

  // The accounts are listed as the wallet lists them: the main account, then the savings.
  await button(page, "Load template Rent").click();
  await dialogNamed(page, "Load template Rent").getByLabel("Account").selectOption({ index: 1 });
  await button(page, "Load").click();
  await expect(page.getByRole("region", { name: "Savings" })).toBeVisible();

  await button(page, "Rename template Rent").click();
  await expect(templates.getByRole("textbox", { name: "Name", exact: true })).toBeFocused();
  await page.keyboard.type("Rent, March");
  await screenshot(page, { ...shot, state: "rename-template" });
  await page.keyboard.press("Enter");
  await expect(button(page, "Rename template Rent, March")).toBeFocused();

  await button(page, "Delete template Rent, March").click();
  const confirm = dialogNamed(page, "Delete template");
  await expect(confirm.getByText(/^Delete the template “Rent, March”\?/)).toBeVisible();
  await screenshot(page, { ...shot, state: "delete-template" });
  await confirm.getByRole("button", { name: "Delete template", exact: true }).click();
  await expect(templates.getByText("Rent, March", { exact: true })).toBeHidden();
  // The template that takes its place takes the focus too.
  await expect(
    button(
      page,
      "Delete template Monthly payroll for the contractors of the Wiśniewska-Kowalczyk renovation"
    )
  ).toBeFocused();
});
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

// What a failed check showed before it gave the plain sentence: the error log's text.
const OLD_WORDING = [/Rejected by chain/, /Details:/, /HTTP request failed for/];
// A narrower window than the default, which the desktop app can be resized to.
const NARROWER_WINDOW_WIDTH = 1200;

/**
 * Checks the failed check's result: the sentence, the detail in the secondary text colour, and
 * nothing of it running past its box or making the page scroll sideways, at the window's default
 * width and at a narrower one.
 */
const expectFailedCheck = async (
  page: Page,
  { sentence, detail }: { sentence: string; detail: string | RegExp }
) => {
  const result = page.getByTestId("check-result");
  await expect(result.getByText(sentence, { exact: true })).toBeVisible();
  const detailText = result.getByTestId("check-detail");
  await expect(detailText).toHaveText(detail);
  await expect(detailText).toHaveCSS(
    "color",
    await resolvedColor(page, "var(--maroni-color-text-secondary)")
  );
  for (const old of OLD_WORDING) {
    await expect(result).not.toContainText(old);
  }
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };
  for (const width of [viewport.width, NARROWER_WINDOW_WIDTH]) {
    await page.setViewportSize({ width, height: viewport.height });
    await settle(page);
    expect(await unreadableText(result), `the check's result at ${width}px`).toEqual([]);
    expect(await sidewaysScrollers(page), `the page at ${width}px`).toEqual([]);
    const { scrollWidth, clientWidth } = await detailText.evaluate(element => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(scrollWidth, `the detail's width at ${width}px`).toBeLessThanOrEqual(clientWidth);
  }
  await page.setViewportSize(viewport);
};

test("a failed check says why in a plain sentence, with the node's words quieter under it", async ({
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
  network.answer(MAINNET_TZKT_HOST, tzktFirstAccountRevealed);

  // The node refuses the third transfer: it names the row, and the error is the node's.
  network.answer(MAINNET_RPC_HOST, nodeRefusingTheThird);
  await openState(page, galleryApp, shot, ["3 operations"]);
  await button(page, "Check").click();
  await expect(page.getByText("Operation 3 would fail")).toBeVisible();
  await expect(page.getByTestId("operation").nth(2)).toHaveAttribute("data-failing", "");
  await expectFailedCheck(page, {
    sentence: "This account doesn't have enough tez for this amount and the fees.",
    detail: "proto.alpha.contract.balance_too_low",
  });
  await screenshot(page, { ...shot, state: "check-failed-with-detail" });

  // The node cannot be reached: the detail is the request's address, one long word.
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
  await expectFailedCheck(page, {
    sentence: "The network couldn't handle the request. Try again in a moment.",
    detail:
      /^HTTP 503 from https:\/\/rpc\.tzbeta\.net\/\S+\/simulate_operation: .*\bService Unavailable$/,
  });
  await page.unrouteAll({ behavior: "wait" });

  // A reason with no detail: the sentence alone.
  await openState(page, galleryApp, { ...shot, state: "check-failed-without-detail" }, [
    "Operation 2 would fail",
  ]);
  const result = page.getByTestId("check-result");
  await expect(
    result.getByText("contract_call is not supported yet", { exact: true })
  ).toBeVisible();
  await expect(result.getByTestId("check-detail")).toHaveCount(0);
  await expect(page.getByTestId("operation").nth(1)).toHaveAttribute("data-failing", "");
});

test("after a batch is cleared, focus goes to the next account's batch, then to the import", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = {
    entry: ENTRY,
    state: "two-accounts",
    theme: "desktop",
    size: gallerySize,
  } as const;
  await openState(page, galleryApp, shot, ["Savings"]);
  const clearBatch = (account: string) =>
    page
      .getByRole("region", { name: account, exact: true })
      .getByRole("button", { name: "Clear batch", exact: true });
  const confirmClear = async () => {
    const confirm = dialogNamed(page, "Clear batch");
    await confirm.getByRole("button", { name: "Clear batch", exact: true }).click();
    await expect(confirm).toBeHidden();
  };

  await clearBatch("Main account").click();
  await confirmClear();
  await expect(clearBatch("Savings")).toBeFocused();

  await clearBatch("Savings").click();
  await confirmClear();
  await expect(page.getByText("Your batch is empty", { exact: true })).toBeVisible();
  await expect(button(page, "Import CSV file")).toBeFocused();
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

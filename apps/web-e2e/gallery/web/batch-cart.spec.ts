import { type Page } from "@playwright/test";

import { openState, record, screenshot, settle } from "../capture";
import { NARROWEST_PHONE_WIDTH } from "../entries";
import { resolvedColor, sidewaysScrollers, unreadableText } from "../layout";
import { expect, test } from "../test";
import { MAINNET_RPC_HOST, MAINNET_TZKT_HOST, tzktFirstAccountRevealed } from "../../src/mainnet";
import { nodePreparingTransfers } from "../../src/mainnetNode";
import { expectFullyCataloged } from "../../src/maroniApi";
import { NEXT_ACCOUNT, RECIPIENT } from "../../src/wallet";

const CART = "batch/cart";

const cart = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Batch", exact: true }) });
const rows = (page: Page) => cart(page).getByTestId("batch-row-description");
const dialogNamed = (page: Page, heading: string) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: heading }) });
const csvFile = (content: string, name = "payroll.csv") => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(content),
});

test("a row is edited where it is: errors stand next to their field, Enter saves and Escape cancels", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = { entry: CART, state: "one-account", theme: "light", size: gallerySize } as const;
  await openState(page, galleryApp, shot, ["2 operations"]);
  const second = (await rows(page).allTextContents())[1] ?? "";

  await cart(page).getByRole("button", { name: "Edit operation 1", exact: true }).click();
  const form = cart(page).getByRole("form", { name: "Edit operation 1" });
  const amount = form.getByLabel("Amount");
  // On a phone the form takes focus, so the keyboard does not open over the row.
  await expect(gallerySize.isPhone ? form : amount).toBeFocused();
  await expect(cart(page).getByRole("button", { name: "Sign", exact: true })).toBeDisabled();
  await expectFullyCataloged(page, "cart with a row being edited");
  await screenshot(page, { ...shot, state: "editing-a-row" });

  await amount.fill("0");
  await form.getByLabel("To").fill("nobody");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form.getByText("Enter an amount above 0")).toBeVisible();
  await expect(form.getByText("Invalid address or contact name")).toBeVisible();
  await expect(amount).toBeFocused();
  await screenshot(page, { ...shot, state: "edit-problems" });

  await amount.fill("1.25");
  await form.getByLabel("To").fill("Savings");
  await form.getByLabel("To").press("Enter");
  await expect(rows(page)).toHaveText(["Send 1.250000 XTZ to Savings", second]);
  const edit = cart(page).getByRole("button", { name: "Edit operation 1", exact: true });
  await expect(edit).toBeFocused();

  // Escape closes the row's form, not the cart.
  await edit.press("Enter");
  await expect(form).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(form).toBeHidden();
  await expect(cart(page)).toBeVisible();
  await expect(edit).toBeFocused();
  await screenshot(page, { ...shot, state: "row-edited" });
});

// The text colour the design system gives a disabled button (`.button:disabled`), as the theme
// resolves it.
const disabledTextColour = async (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--maroni-color-gray-300)";
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });

test("what waits for an open row form looks disabled, in both themes", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  for (const theme of ["light", "dark"] as const) {
    const shot = { entry: CART, state: "one-account", theme, size: gallerySize } as const;
    await openState(page, galleryApp, shot, ["2 operations"]);
    await cart(page).getByRole("button", { name: "Edit operation 1", exact: true }).click();
    await expect(cart(page).getByRole("form", { name: "Edit operation 1" })).toBeVisible();

    const disabled = await disabledTextColour(page);
    for (const name of ["Save as template", "Check", "Sign"]) {
      const button = cart(page).getByRole("button", { name, exact: true });
      await expect(button, `${name} in the ${theme} theme`).toBeDisabled();
      await expect(button, `${name} in the ${theme} theme`).toHaveCSS("color", disabled);
    }
    if (theme === "dark") {
      await screenshot(page, { ...shot, state: "editing-a-row" });
    }
  }
});

test("after Clear all, focus goes to the next account's batch, then to the import", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = {
    entry: CART,
    state: "several-accounts",
    theme: "light",
    size: gallerySize,
  } as const;
  await openState(page, galleryApp, shot, ["Savings"]);
  const clearAll = (account: string) =>
    cart(page)
      .getByRole("region", { name: account, exact: true })
      .getByRole("button", { name: "Clear all", exact: true });
  const confirmClear = async () => {
    const confirm = dialogNamed(page, "Clear batch");
    await confirm.getByRole("button", { name: "Clear batch", exact: true }).click();
    await expect(confirm).toBeHidden();
  };

  await clearAll("Main account").click();
  await confirmClear();
  await expect(clearAll("Savings")).toBeFocused();

  await clearAll("Savings").click();
  await confirmClear();
  await expect(cart(page).getByText("Your batch is empty", { exact: true })).toBeVisible();
  await expect(cart(page).getByLabel("Import CSV file", { exact: true })).toBeFocused();
});

test("a CSV file goes in through the file input, and a bad one says which rows and why", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = { entry: CART, state: "one-account", theme: "light", size: gallerySize } as const;
  await openState(page, galleryApp, shot, ["2 operations"]);
  const input = cart(page).getByLabel("Import CSV file", { exact: true });
  const problem = cart(page).getByTestId("import-problem");

  await input.setInputFiles(
    csvFile(`recipient,amount\n${RECIPIENT},1\n\n${RECIPIENT},1.5.0\nnobody,2\n`)
  );
  await expect(problem).toContainText(
    "Nothing was added. Fix these 2 rows and import the file again."
  );
  await expect(problem.getByRole("listitem")).toHaveText([
    "Row 4: Invalid csv value: amount",
    "Row 5: Invalid csv value: recipient",
  ]);
  await expect(rows(page)).toHaveCount(2);
  await problem.scrollIntoViewIfNeeded();
  await screenshot(page, { ...shot, state: "import-row-errors" });

  await input.setInputFiles({
    name: "payroll.xlsx",
    mimeType: "application/zip",
    buffer: Buffer.from("PK"),
  });
  await expect(problem).toHaveText(
    "This is not a CSV file. Choose a file whose name ends in .csv."
  );
  await screenshot(page, { ...shot, state: "import-not-csv" });

  // What an agent does: the catalog's file input takes a file as a person's choice does.
  const imported = await page.evaluate(
    ({ content }) => {
      const cataloged = window.maroniApi
        .list()
        .find(control => control.label === "Import CSV file" && control.role === "file");
      return (
        cataloged !== undefined &&
        window.maroniApi.setFiles(cataloged.id, [{ name: "march.csv", content, type: "text/csv" }])
      );
    },
    { content: `${RECIPIENT},3\n${NEXT_ACCOUNT},4.5\n` }
  );
  expect(imported).toBe(true);
  await expect(rows(page)).toHaveCount(4);
  await expect(problem).toBeHidden();
  await expect(page.getByText("Added 2 operations from march.csv to Main account.")).toBeVisible();
  await screenshot(page, { ...shot, state: "imported" });
});

test("templates are saved, renamed, refused and deleted from the cart", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = { entry: CART, state: "one-account", theme: "light", size: gallerySize } as const;
  await openState(page, galleryApp, shot, ["2 operations"]);

  await cart(page).getByRole("button", { name: "Save as template", exact: true }).click();
  const save = dialogNamed(page, "Save as template");
  await expect(
    save.getByText(
      "The template keeps these recipients and amounts, encrypted with your wallet in this browser."
    )
  ).toBeVisible();
  await save.getByRole("button", { name: "Save template", exact: true }).click();
  await expect(save.getByText("A template needs a name.")).toBeVisible();
  await expectFullyCataloged(page, "save as template");
  await screenshot(page, { ...shot, state: "save-template-needs-a-name" });
  await save.getByLabel("Name").fill("Payroll");
  await save.getByLabel("Name").press("Enter");
  await expect(save).toBeHidden();

  const templates = cart(page).getByRole("region", { name: "Templates" });
  await expect(templates.getByText("Payroll", { exact: true })).toBeVisible();
  await templates.getByRole("button", { name: "Rename template Payroll", exact: true }).click();
  await expect(templates.getByRole("textbox", { name: "Name", exact: true })).toBeFocused();
  await page.keyboard.type("Payroll, March");
  await templates.scrollIntoViewIfNeeded();
  await screenshot(page, { ...shot, state: "rename-template" });
  await page.keyboard.press("Enter");
  const renamed = templates.getByRole("button", {
    name: "Rename template Payroll, March",
    exact: true,
  });
  await expect(renamed).toBeFocused();

  await templates.getByRole("button", { name: "Delete template Payroll, March" }).click();
  const confirm = dialogNamed(page, "Delete template");
  await expect(confirm.getByText(/^Delete the template “Payroll, March”\?/)).toBeVisible();
  await screenshot(page, { ...shot, state: "delete-template" });
  await confirm.getByRole("button", { name: "Delete template", exact: true }).click();
  await expect(templates.getByText("No templates on Mainnet yet.", { exact: false })).toBeVisible();
  // With no template left to take it, focus stays in the cart.
  await expect(cart(page).locator(":focus")).toHaveCount(1);
});

test("a template loads after what is queued, and one the batch cannot hold says why, next to it", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = { entry: CART, state: "templates", theme: "light", size: gallerySize } as const;
  await openState(page, galleryApp, shot, ["2 operations", "Mint and pay"]);
  const templates = cart(page).getByRole("region", { name: "Templates" });

  await templates.getByRole("button", { name: "Load template Mint and pay", exact: true }).click();
  await expect(
    templates.getByText(
      "This template has a contract call or a contract origination, which a batch cannot hold yet. Save a template without them and load that one."
    )
  ).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await templates.scrollIntoViewIfNeeded();
  await screenshot(page, { ...shot, state: "load-refused" });

  await templates.getByRole("button", { name: "Load template Rent", exact: true }).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).last()).toHaveText(/^Send 850\.000000 XTZ to /);
});

test("a token row edits in the token's units and an NFT row in whole pieces", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot = {
    entry: CART,
    state: "transfers-and-tokens",
    theme: "light",
    size: gallerySize,
  } as const;
  await openState(page, galleryApp, shot, ["Edit operation 3"]);

  await cart(page).getByRole("button", { name: "Edit operation 2", exact: true }).click();
  const token = cart(page).getByRole("form", { name: "Edit operation 2" });
  await expect(token.getByLabel("Amount")).toHaveValue("25");
  await expect(token.getByText("USDt", { exact: true })).toBeVisible();
  await screenshot(page, { ...shot, state: "editing-a-token" });
  await token.getByRole("button", { name: "Cancel", exact: true }).click();

  await cart(page).getByRole("button", { name: "Edit operation 3", exact: true }).click();
  const nft = cart(page).getByRole("form", { name: "Edit operation 3" });
  await nft.getByLabel("Quantity").fill("1.5");
  await nft.getByLabel("Quantity").press("Enter");
  await expect(nft.getByText("Enter a whole number")).toBeVisible();
  await screenshot(page, { ...shot, state: "edit-nft-quantity" });
  await nft.getByLabel("Quantity").fill("1");
  await nft.getByLabel("Quantity").press("Enter");
  await expect(rows(page).nth(2)).toHaveText("Send 1 × Sunset over the lagoon to Savings");
});

test("a cart row moves up with the keyboard and keeps the focus", async ({
  page,
  browser,
  galleryApp,
  gallerySize,
}, testInfo) => {
  const shot = { entry: CART, state: "one-account", theme: "light", size: gallerySize } as const;
  const moveSecondUp = async (on: Page) => {
    await openState(on, galleryApp, shot, ["2 operations"]);
    const before = await rows(on).allTextContents();
    await cart(on).getByRole("button", { name: "Move operation 2 up", exact: true }).focus();
    await on.keyboard.press("Enter");
    await expect(rows(on)).toHaveText([before[1] ?? "", before[0] ?? ""]);
    await expect(
      cart(on).getByRole("button", { name: "Move operation 1 down", exact: true })
    ).toBeFocused();
  };

  await moveSecondUp(page);
  await screenshot(page, { ...shot, state: "moved-with-the-keyboard" });
  await record(
    browser,
    testInfo,
    galleryApp,
    { ...shot, state: "move-with-the-keyboard" },
    moveSecondUp
  );
});

test("Check marks the operation the node refuses, and says the batch would go through once it accepts", async ({
  page,
  network,
  galleryApp,
  gallerySize,
}) => {
  const shot = { entry: CART, state: "one-account", theme: "light", size: gallerySize } as const;
  // The node refuses every transfer for the balance it knows; the app then asks TzKT whether
  // the account has revealed its key.
  network.answer(MAINNET_TZKT_HOST, tzktFirstAccountRevealed);
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers("balance too low"));
  await openState(page, galleryApp, shot, ["2 operations"]);
  await cart(page).getByRole("button", { name: "Check", exact: true }).click();
  await expect(cart(page).getByText("Operation 1 would fail")).toBeVisible();
  await expect(cart(page).getByTestId("batch-row").first()).toHaveAttribute("data-failing", "");
  await expect(cart(page).getByText("Would fail", { exact: true })).toBeVisible();
  await screenshot(page, { ...shot, state: "check-failed" });

  // Answered before the earlier answers: the node now accepts both transfers.
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers("applied"));
  await openState(page, galleryApp, shot, ["2 operations"]);
  await cart(page).getByRole("button", { name: "Check", exact: true }).click();
  await expect(cart(page).getByText("The batch would go through")).toBeVisible();
  await expect(cart(page).getByText(/^Total fee: /)).toBeVisible();
  await screenshot(page, { ...shot, state: "check-passed" });
});

// What a failed check showed before it gave the plain sentence: the error log's text.
const OLD_WORDING = [/Rejected by chain/, /Details:/, /HTTP request failed for/];

/**
 * Checks the failed check's result in the cart: the sentence, the detail in the secondary text
 * colour, and nothing of it running past its box or making the screen scroll sideways, at the
 * project's size and, on a phone, at the narrowest phone's width.
 */
const expectFailedCheck = async (
  page: Page,
  { sentence, detail, isPhone }: { sentence: string; detail: string | RegExp; isPhone: boolean }
) => {
  const result = cart(page).getByRole("status");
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
  for (const width of isPhone ? [viewport.width, NARROWEST_PHONE_WIDTH] : [viewport.width]) {
    await page.setViewportSize({ width, height: viewport.height });
    await settle(page);
    expect(await unreadableText(result), `the check's result at ${width}px`).toEqual([]);
    expect(await sidewaysScrollers(page), `the screen at ${width}px`).toEqual([]);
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
  network.answer(MAINNET_TZKT_HOST, tzktFirstAccountRevealed);
  for (const theme of ["light", "dark"] as const) {
    const shot = { entry: CART, state: "one-account", theme, size: gallerySize } as const;

    // The node refuses the first transfer: it names the row, and the error is the node's.
    network.answer(MAINNET_RPC_HOST, nodePreparingTransfers("balance too low"));
    await openState(page, galleryApp, shot, ["2 operations"]);
    await cart(page).getByRole("button", { name: "Check", exact: true }).click();
    await expect(cart(page).getByText("Operation 1 would fail")).toBeVisible();
    await expect(cart(page).getByTestId("batch-row").first()).toHaveAttribute("data-failing", "");
    await expectFailedCheck(page, {
      sentence: "This account doesn't have enough tez for this amount and the fees.",
      detail: "proto.024-PtTALLiN.tez.subtraction_underflow",
      isPhone: gallerySize.isPhone,
    });
    await cart(page).getByRole("status").scrollIntoViewIfNeeded();
    await screenshot(page, { ...shot, state: "check-failed-with-detail" });
    network.answer(MAINNET_RPC_HOST, nodePreparingTransfers("applied"));

    // The node cannot be reached: the detail is the request's address, one long word.
    await page.route("**/chains/main/blocks/head/helpers/scripts/simulate_operation", async route =>
      route.fulfill({
        status: 503,
        headers: { "Access-Control-Allow-Origin": "*" },
        body: "Service Unavailable",
      })
    );
    await openState(page, galleryApp, shot, ["2 operations"]);
    await cart(page).getByRole("button", { name: "Check", exact: true }).click();
    await expect(cart(page).getByText("This is not caused by one operation.")).toBeVisible();
    await expectFailedCheck(page, {
      sentence: "The network couldn't handle the request. Try again in a moment.",
      detail:
        /^HTTP 503 from https:\/\/rpc\.tzbeta\.net\/\S+\/simulate_operation: .*\bService Unavailable$/,
      isPhone: gallerySize.isPhone,
    });
    await cart(page).getByRole("status").scrollIntoViewIfNeeded();
    await screenshot(page, { ...shot, state: "check-failed-node-unreachable" });
    await page.unrouteAll({ behavior: "wait" });

    // A reason with no detail: the sentence alone.
    await openState(page, galleryApp, { ...shot, state: "check-failed-without-detail" }, [
      "Operation 2 would fail",
    ]);
    const result = cart(page).getByRole("status");
    await expect(
      result.getByText("contract_call is not supported yet", { exact: true })
    ).toBeVisible();
    await expect(result.getByTestId("check-detail")).toHaveCount(0);
    await expect(cart(page).getByTestId("batch-row").nth(1)).toHaveAttribute("data-failing", "");
  }
});

test("the cart drawer slides in, and with Reduce motion on it fades in place", async ({
  browser,
  galleryApp,
  gallerySize,
}, testInfo) => {
  for (const reduceMotion of [false, true]) {
    const shot = {
      entry: "batch/header",
      state: "open-the-cart",
      theme: "dark",
      size: gallerySize,
      reduceMotion,
    } as const;
    await record(browser, testInfo, galleryApp, shot, async page => {
      await openState(page, galleryApp, { ...shot, state: "two-queued" }, ["Batch, 2 operations"]);
      await page.getByRole("button", { name: "Batch, 2 operations", exact: true }).click();
      await expect(cart(page)).toBeVisible();
      await expect(rows(page)).toHaveCount(2);
      // The rest of the movement, for the recording.
      await page.waitForTimeout(800);
    });
  }
});

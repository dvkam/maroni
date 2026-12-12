import { type Locator, type Page } from "@playwright/test";
import { formatPkh } from "@maroni/tezos";
import { LocalForger } from "@taquito/local-forging";
import { PrefixV2, b58Encode, verifySignature } from "@taquito/utils";

import {
  confirmWithPassword,
  fillSendForm,
  openSendForm,
  sendForm,
  signPage,
  unlock,
} from "../../src/app";
import { MAINNET_RPC_HOST } from "../../src/mainnet";
import {
  BRANCH,
  NODE_ANSWERS,
  OPERATION_HASH,
  PROTOCOL,
  nodeAcceptingTransfers,
  nodePreparingTransfers,
} from "../../src/mainnetNode";
import { expectFullyCataloged } from "../../src/maroniApi";
import { type NetworkGuard } from "../../src/network";
import { expect, test } from "../../src/test";
import {
  FIRST_ACCOUNT,
  FIRST_ACCOUNT_PUBLIC_KEY,
  NEXT_ACCOUNT,
  PASSWORD,
  RECIPIENT,
} from "../../src/wallet";

// Two transfers to two addresses the wallet does not know, as a person types them and as the
// operation carries them.
const FIRST = { amount: "1", recipient: RECIPIENT, mutez: "1000000" };
const SECOND = { amount: "2", recipient: NEXT_ACCOUNT, mutez: "2000000" };

// How the cart names a transfer to an address it does not know, and how the sign page does.
const inCart = ({ amount, recipient }: { amount: string; recipient: string }) =>
  `Send ${Number(amount).toFixed(6)} XTZ to ${formatPkh(recipient)}`;
const onSignPage = ({ amount, recipient }: { amount: string; recipient: string }) =>
  `Send ${Number(amount).toFixed(6)} XTZ to ${recipient}`;

const cartButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const cart = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Batch", exact: true }) });

const cartRows = (page: Page) => cart(page).getByTestId("batch-row-description");

const dialogNamed = (page: Page, heading: string) =>
  page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: heading, exact: true }) });

// One transfer of the signed operation, by the fields the tests compare.
const transaction = (
  counter: string,
  { mutez, recipient }: { mutez: string; recipient: string }
) => ({
  kind: "transaction",
  source: FIRST_ACCOUNT,
  counter,
  amount: mutez,
  destination: recipient,
});

/**
 * Confirms the open batch sign page with the password, waits until the operation is in a block,
 * checks that the node was given one operation, signed with the first account's key under the
 * watermark of an operation, and returns its contents and the success step.
 */
const signAndReadInjection = async (page: Page, network: NetworkGuard) => {
  const answeredBeforeConfirming = network.answered().length;
  await confirmWithPassword(page, PASSWORD);

  const success: Locator = dialogNamed(page, "Operation submitted");
  await expect(success).toBeVisible();
  // Taquito keeps watching for the operation's block after the success step opens.
  await expect
    .poll(() => network.answered().map(({ fixture }) => fixture))
    .toContain(NODE_ANSWERS.includingBlock);

  const injections = network
    .answered()
    .slice(answeredBeforeConfirming)
    .filter(({ fixture }) => fixture === NODE_ANSWERS.injection);
  expect(injections).toHaveLength(1);
  const signedHex: unknown = JSON.parse(injections[0]?.body ?? "null");
  if (typeof signedHex !== "string") {
    throw new Error("The injection did not send the operation as a hex string");
  }
  // An Ed25519 signature is the last 64 bytes; the forged operation comes before it.
  const forged = signedHex.slice(0, -128);
  const signature = b58Encode(signedHex.slice(-128), PrefixV2.Ed25519Signature);
  const parsed = await new LocalForger(PROTOCOL).parse(forged);
  expect(parsed.branch).toBe(BRANCH);
  expect(verifySignature(forged, FIRST_ACCOUNT_PUBLIC_KEY, signature, new Uint8Array([3]))).toBe(
    true
  );
  const contents = parsed.contents.map(content => ({
    kind: content.kind,
    source: "source" in content ? content.source : undefined,
    counter: "counter" in content ? content.counter : undefined,
    amount: "amount" in content ? content.amount : undefined,
    destination: "destination" in content ? content.destination : undefined,
  }));
  return { contents, success };
};

test("two transfers queued from the send form are signed as one operation, in the order the cart gives them", async ({
  page,
  network,
}) => {
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers());
  network.answer(MAINNET_RPC_HOST, nodeAcceptingTransfers);
  await page.goto("/");
  await unlock(page);
  await expect(cartButton(page, "Batch, empty")).toBeVisible();

  for (const transfer of [FIRST, SECOND]) {
    await openSendForm(page);
    await fillSendForm(page, transfer);
    await sendForm(page).getByRole("button", { name: "Add to batch", exact: true }).click();
    await expect(sendForm(page)).toBeHidden();
  }

  await cartButton(page, "Batch, 2 operations").click();
  await expect(cartRows(page)).toHaveText([inCart(FIRST), inCart(SECOND)]);
  await expectFullyCataloged(page, "batch cart");

  // The second transfer goes first, moved with the keyboard; focus stays on the moved row.
  const moveUp = cart(page).getByRole("button", { name: "Move operation 2 up", exact: true });
  await moveUp.focus();
  await page.keyboard.press("Enter");
  await expect(cartRows(page)).toHaveText([inCart(SECOND), inCart(FIRST)]);
  await expect(
    cart(page).getByRole("button", { name: "Move operation 1 down", exact: true })
  ).toBeFocused();

  await cart(page).getByRole("button", { name: "Sign", exact: true }).click();
  const sign = signPage(page);
  await expect(sign).toBeVisible();
  await expect(sign.getByTestId("sign-network")).toHaveText("Network:Mainnet");
  await expect(sign.getByRole("listitem")).toHaveText([onSignPage(SECOND), onSignPage(FIRST)]);
  await expectFullyCataloged(page, "batch sign page");

  const { contents, success } = await signAndReadInjection(page, network);
  // Both transfers in one operation, in the cart's order, one counter after the other.
  expect(contents).toEqual([transaction("42", SECOND), transaction("43", FIRST)]);
  await expect(success.getByRole("link", { name: "View in TzKT" })).toHaveAttribute(
    "href",
    `https://tzkt.io/${OPERATION_HASH}`
  );

  // Once the network has taken it, the batch is gone.
  await success.getByRole("button", { name: "Close", exact: true }).click();
  await cartButton(page, "Batch, empty").click();
  await expect(cart(page).getByText("Your batch is empty", { exact: true })).toBeVisible();
  await expect(cartRows(page)).toHaveCount(0);
});

test("a CSV file imported into the cart, one amount edited, saved as a template, cleared and loaded again, is signed as one operation", async ({
  page,
  network,
}) => {
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers());
  network.answer(MAINNET_RPC_HOST, nodeAcceptingTransfers);
  await page.goto("/");
  await unlock(page);
  await cartButton(page, "Batch, empty").click();

  // The file names its columns in its first row, as a spreadsheet exports it.
  await cart(page)
    .getByLabel("Import CSV file", { exact: true })
    .setInputFiles({
      name: "payroll.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        `recipient,amount\n${FIRST.recipient},${FIRST.amount}\n${SECOND.recipient},${SECOND.amount}\n`
      ),
    });
  await expect(cartRows(page)).toHaveText([inCart(FIRST), inCart(SECOND)]);
  await expectFullyCataloged(page, "batch cart after an import");

  // The second transfer's amount, edited in its row.
  const EDITED = { ...SECOND, amount: "2.5", mutez: "2500000" };
  await cart(page).getByRole("button", { name: "Edit operation 2", exact: true }).click();
  const form = cart(page).getByRole("form", { name: "Edit operation 2" });
  await expect(form.getByLabel("Amount")).toHaveValue(SECOND.amount);
  await form.getByLabel("Amount").fill(EDITED.amount);
  await form.getByLabel("Amount").press("Enter");
  await expect(cartRows(page)).toHaveText([inCart(FIRST), inCart(EDITED)]);

  await cart(page).getByRole("button", { name: "Save as template", exact: true }).click();
  const save = dialogNamed(page, "Save as template");
  await save.getByLabel("Name").fill("Payroll");
  await save.getByLabel("Name").press("Enter");
  await expect(save).toBeHidden();

  await cart(page).getByRole("button", { name: "Clear all", exact: true }).click();
  const clear = dialogNamed(page, "Clear batch");
  await clear.getByRole("button", { name: "Clear batch", exact: true }).click();
  await expect(cart(page).getByText("Your batch is empty", { exact: true })).toBeVisible();

  await cart(page).getByRole("button", { name: "Load template Payroll", exact: true }).click();
  await expect(cartRows(page)).toHaveText([inCart(FIRST), inCart(EDITED)]);

  await cart(page).getByRole("button", { name: "Sign", exact: true }).click();
  const sign = signPage(page);
  await expect(sign.getByRole("listitem")).toHaveText([onSignPage(FIRST), onSignPage(EDITED)]);

  const { contents } = await signAndReadInjection(page, network);
  // The file's transfers, with the edited amount, in one operation.
  expect(contents).toEqual([transaction("42", FIRST), transaction("43", EDITED)]);
});

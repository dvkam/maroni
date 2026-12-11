import { type Page } from "@playwright/test";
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
const inCart = ({ amount, recipient }: typeof FIRST) =>
  `Send ${amount}.000000 XTZ to ${formatPkh(recipient)}`;
const onSignPage = ({ amount, recipient }: typeof FIRST) =>
  `Send ${amount}.000000 XTZ to ${recipient}`;

const cartButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const cart = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Batch", exact: true }) });

const cartRows = (page: Page) => cart(page).getByTestId("batch-row-description");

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
  const answeredBeforeConfirming = network.answered().length;

  await confirmWithPassword(page, PASSWORD);

  const success = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Operation submitted", exact: true }) });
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
  // Both transfers in one operation, in the cart's order, one counter after the other.
  expect(
    parsed.contents.map(content => ({
      kind: content.kind,
      source: "source" in content ? content.source : undefined,
      counter: "counter" in content ? content.counter : undefined,
      amount: "amount" in content ? content.amount : undefined,
      destination: "destination" in content ? content.destination : undefined,
    }))
  ).toEqual([
    {
      kind: "transaction",
      source: FIRST_ACCOUNT,
      counter: "42",
      amount: SECOND.mutez,
      destination: SECOND.recipient,
    },
    {
      kind: "transaction",
      source: FIRST_ACCOUNT,
      counter: "43",
      amount: FIRST.mutez,
      destination: FIRST.recipient,
    },
  ]);
  // Signed with the first account's key, under the watermark of an operation.
  expect(verifySignature(forged, FIRST_ACCOUNT_PUBLIC_KEY, signature, new Uint8Array([3]))).toBe(
    true
  );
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

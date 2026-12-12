import { type Page } from "@playwright/test";
import { formatPkh } from "@maroni/tezos";
import { LocalForger } from "@taquito/local-forging";
import { PrefixV2, b58Encode, verifySignature } from "@taquito/utils";

import {
  amountField,
  confirmWithPassword,
  fillSendForm,
  notifications,
  openSendForm,
  prepareSend,
  previewButton,
  recipientField,
  sendForm,
  signPage,
  unlock,
} from "../../src/app";
import {
  MAINNET_RPC_HOST,
  MAINNET_TZKT_HOST,
  PROTOCOL_CONSTANTS,
  tzktFirstAccountRevealed,
} from "../../src/mainnet";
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

// Every test starts from the stored wallet in a browser context of its own, and the node answers
// that a test adds are its own: only the tests that confirm with the right password let the node
// accept an injection, and that node is the suite's.

// 12.5 tez, as a person types it and in mutez, as the operation carries it.
const AMOUNT = "12.5";
const AMOUNT_MUTEZ = "12500000";

// The fee the answered simulation implies, in mutez. Taquito prices a transfer at the mempool's
// minimal fee of 100 mutez plus a fifth, 0.1 mutez per unit of gas and 1 mutez per byte
// (Estimate.suggestedFeeMutez): the simulation reports 100 gas, and the simulated operation is
// 89 bytes forged and 64 bytes of signature, so 120 + 10 + 153 = 283 mutez.
const FEE_MUTEZ = "283";

// The message of a wrong password that starts no wait (WrongPasswordError in
// packages/crypto/src/vault/attemptLimiter.ts).
const WRONG_PASSWORD_MESSAGE = "Wrong password.";

// A labelled part of the sign page, such as "From" or "To".
const signPageField = (page: Page, label: string) =>
  signPage(page)
    .getByRole("group")
    .filter({ has: page.getByText(label, { exact: true }) });

const addressIn = (page: Page, label: string) =>
  signPageField(page, label).getByRole("button", { name: "Copy Address" });

const openUnlockedSendForm = async (page: Page) => {
  await page.goto("/");
  await unlock(page);
  await openSendForm(page);
};

const fixtures = (network: NetworkGuard) => network.answered().map(({ fixture }) => fixture);

const simulations = (network: NetworkGuard) =>
  fixtures(network).filter(fixture => fixture === NODE_ANSWERS.simulation);

test("a transfer reaches the sign page with the recipient, amount and fee of the simulation", async ({
  page,
  network,
}) => {
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers());
  await openUnlockedSendForm(page);
  await expectFullyCataloged(page, "send tez form");

  await fillSendForm(page, { amount: AMOUNT, recipient: RECIPIENT });
  await previewButton(page).click();

  const sign = signPage(page);
  await expect(sign).toBeVisible();
  await expect(
    signPageField(page, "Amount").getByRole("heading", { name: "12.500000 XTZ", exact: true })
  ).toBeVisible();
  await expect(sign.getByTestId("fee")).toHaveText("0.000283 XTZ");
  await expect(addressIn(page, "From")).toHaveText(formatPkh(FIRST_ACCOUNT));
  // An address the wallet does not know is shown in full.
  await expect(addressIn(page, "To")).toHaveText(RECIPIENT);
  // The network the operation was prepared on, which it is sent on.
  const networkLine = sign.getByTestId("sign-network");
  await expect(networkLine.getByRole("heading", { name: "Network:", exact: true })).toBeVisible();
  await expect(networkLine.getByText("Mainnet", { exact: true })).toBeVisible();

  // The fee and the limits the operation is sent with: the gas of the simulation, and no storage
  // for a transfer to an account that exists. They are under "Advanced", which starts closed, so
  // only the fee above shows until a person opens it.
  const advanced = sign.getByRole("button", { name: "Advanced", exact: true });
  const limits = [
    ["Fee", "0.000283"],
    ["Gas limit", "100"],
    ["Storage limit", "0"],
  ] as const;
  await expect(advanced).toHaveAttribute("aria-expanded", "false");
  for (const [limit] of limits) {
    await expect(sign.getByLabel(limit, { exact: true })).toBeHidden();
  }

  await advanced.click();
  await expect(advanced).toHaveAttribute("aria-expanded", "true");
  for (const [limit, value] of limits) {
    const field = sign.getByRole("spinbutton", { name: limit, exact: true });
    await expect(field).toBeVisible();
    await expect(field).toHaveValue(value);
  }
  await expectFullyCataloged(page, "sign page");

  await advanced.click();
  await expect(advanced).toHaveAttribute("aria-expanded", "false");
  for (const [limit] of limits) {
    await expect(sign.getByLabel(limit, { exact: true })).toBeHidden();
  }

  expect(simulations(network)).toHaveLength(1);
});

test("in a short window the sign page opens at its top and scrolls to Confirm, the page behind staying put", async ({
  page,
  network,
}) => {
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers());
  await page.setViewportSize({ width: 1280, height: 560 });
  await openUnlockedSendForm(page);
  await prepareSend(page, { amount: AMOUNT, recipient: RECIPIENT });

  const sign = signPage(page);
  const confirm = sign.getByRole("button", { name: "Confirm transaction", exact: true });
  expect((await sign.boundingBox())?.height, "the sign page against the window").toBeGreaterThan(
    560
  );
  // The modal's viewport, the dialog's parent, is what scrolls.
  const modalScroll = async () => sign.evaluate(element => element.parentElement?.scrollTop ?? 0);
  const pageScroll = async () => page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
  expect(await modalScroll()).toBe(0);
  await expect.poll(async () => (await sign.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(0);
  await expect(
    sign.getByRole("heading", { name: "Confirm Transaction", exact: true })
  ).toBeInViewport();
  await expect(sign.getByRole("button", { name: "Close", exact: true })).toBeInViewport();
  await expect(confirm).not.toBeInViewport();

  const pageBefore = await pageScroll();
  await page.mouse.move(640, 280);
  await expect(async () => {
    await page.mouse.wheel(0, 400);
    await expect(confirm).toBeInViewport({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  expect(await modalScroll()).toBeGreaterThan(0);
  expect(await pageScroll()).toBe(pageBefore);
});

test("the send form keeps a wrong recipient and too large an amount from continuing", async ({
  page,
  network,
}) => {
  await openUnlockedSendForm(page);
  const form = sendForm(page);

  await amountField(page).fill("1");
  await recipientField(page).fill("tz1NotAnAddress");
  await recipientField(page).blur();
  await expect(form.getByText("Invalid address or contact name", { exact: true })).toBeVisible();
  await expect(previewButton(page)).toBeDisabled();

  // One mutez more than the balance the account card shows.
  await recipientField(page).fill(RECIPIENT);
  await amountField(page).fill("1234.567892");
  await expect(form.getByText("Insufficient funds", { exact: true })).toBeVisible();
  await expect(form.getByText("Invalid address or contact name", { exact: true })).toBeHidden();
  await expect(previewButton(page)).toBeDisabled();

  // The whole balance is allowed.
  await amountField(page).fill("1234.567891");
  await expect(form.getByText("Insufficient funds", { exact: true })).toBeHidden();
  await expect(previewButton(page)).toBeEnabled();
  // Nothing was sent to the node to estimate, which this test does not answer.
  expect(simulations(network)).toEqual([]);
});

test("the wallet's next address is accepted as the recipient", async ({ page, network }) => {
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers());
  await openUnlockedSendForm(page);

  // The address after the first one of the same seed phrase, which this wallet has not added.
  await prepareSend(page, { amount: "1", recipient: NEXT_ACCOUNT });

  await expect(addressIn(page, "To")).toHaveText(NEXT_ACCOUNT);
  expect(simulations(network)).toHaveLength(1);
});

test("a simulation the node refuses keeps the form open and says why", async ({
  page,
  network,
}) => {
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers("balance too low"));
  network.answer(MAINNET_TZKT_HOST, tzktFirstAccountRevealed);
  await openUnlockedSendForm(page);

  // Within the balance TzKT reported, so the form lets it through; the node knows less.
  await fillSendForm(page, { amount: "100", recipient: RECIPIENT });
  await previewButton(page).click();

  // The sentence for the person; the node's error id stays in the error log.
  await expect(notifications(page)).toContainText(
    "This account doesn't have enough tez for this amount and the fees."
  );
  await expect(notifications(page)).not.toContainText("proto.");
  await expect(sendForm(page)).toBeVisible();
  await expect(signPage(page)).toBeHidden();
  await expect(previewButton(page)).toBeEnabled();
  expect(simulations(network)).toHaveLength(1);
});

test("a wrong password on the sign page signs nothing and sends nothing", async ({
  page,
  network,
}) => {
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers());
  await openUnlockedSendForm(page);
  await prepareSend(page, { amount: AMOUNT, recipient: RECIPIENT });
  const answeredBeforeConfirming = network.answered().length;

  await confirmWithPassword(page, `${PASSWORD}?`);

  // The first wrong password starts no wait. The password field says so and keeps what was
  // typed, and the message under it is announced as an alert. It is said there only: a wrong
  // password is not a failure of the app, so no notification shows it.
  const password = signPage(page).getByLabel("Password", { exact: true });
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAccessibleDescription(WRONG_PASSWORD_MESSAGE);
  await expect(password).toHaveValue(`${PASSWORD}?`);
  await expect(page.getByRole("alert").filter({ hasText: WRONG_PASSWORD_MESSAGE })).toHaveCount(1);
  await expect(signPage(page).getByRole("alert")).toHaveText(WRONG_PASSWORD_MESSAGE);
  await expect(notifications(page)).not.toContainText(WRONG_PASSWORD_MESSAGE);
  await expect(signPage(page)).toBeVisible();

  // Correcting the password takes the error away from the field.
  await password.fill(PASSWORD);
  await expect(password).not.toHaveAttribute("aria-invalid");
  await expect(password).not.toHaveAccessibleDescription(WRONG_PASSWORD_MESSAGE);
  await expect(signPage(page).getByText(WRONG_PASSWORD_MESSAGE, { exact: true })).toBeHidden();

  // The password is checked before a toolkit is made, so the node hears nothing more: no second
  // simulation and no injection, which this test does not answer either.
  expect(network.answered().slice(answeredBeforeConfirming)).toEqual([]);
  expect(network.refused()).toEqual([]);
});

test("the right password sends the transfer once, signed for the entered recipient and amount", async ({
  page,
  network,
}) => {
  network.answer(MAINNET_RPC_HOST, nodePreparingTransfers());
  network.answer(MAINNET_RPC_HOST, nodeAcceptingTransfers);
  await openUnlockedSendForm(page);
  await prepareSend(page, { amount: AMOUNT, recipient: RECIPIENT });
  const answeredBeforeConfirming = network.answered().length;

  await confirmWithPassword(page, PASSWORD);

  const success = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Operation submitted", exact: true }) });
  await expect(success).toBeVisible();
  await expect(success.getByRole("link", { name: "View in TzKT" })).toHaveAttribute(
    "href",
    `https://tzkt.io/${OPERATION_HASH}`
  );
  await expectFullyCataloged(page, "operation submitted");
  // Taquito keeps watching for the operation's block after the success step opens, and stops at
  // the block that includes it.
  await expect.poll(() => fixtures(network)).toContain(NODE_ANSWERS.includingBlock);

  const toNode = network
    .answered()
    .slice(answeredBeforeConfirming)
    .filter(({ request }) => request.includes(` https://${MAINNET_RPC_HOST}/`));
  expect(toNode.map(({ fixture }) => fixture)).toEqual([
    // The level to watch for the operation's block from (sendOperations in Taquito's wallet).
    NODE_ANSWERS.headAtSending,
    // Taquito estimates the operation again, with the fee and limits of the sign page
    // (RPCEstimateProvider.batch and PrepareProvider.batch): the second protocols request is the
    // local forger's, and the chain id is checked against mainnet's before anything is signed.
    PROTOCOL_CONSTANTS,
    PROTOCOL_CONSTANTS,
    NODE_ANSWERS.key,
    NODE_ANSWERS.branch,
    NODE_ANSWERS.protocols,
    NODE_ANSWERS.account,
    NODE_ANSWERS.mempoolFees,
    NODE_ANSWERS.protocols,
    NODE_ANSWERS.chainId,
    NODE_ANSWERS.simulation,
    // It prepares the operation with those values, forges it locally and signs it
    // (PrepareProvider.batch, RPCBatchProvider.send) ...
    PROTOCOL_CONSTANTS,
    NODE_ANSWERS.key,
    NODE_ANSWERS.branch,
    NODE_ANSWERS.protocols,
    NODE_ANSWERS.account,
    // ... and has the node check and accept it (Provider.signAndInject).
    NODE_ANSWERS.preapply,
    NODE_ANSWERS.injection,
    // Then it looks for the operation in the blocks from the head on (WalletOperation, and
    // PollingSubscribeProvider, which paces itself by the block delay).
    NODE_ANSWERS.blockAtSending,
    PROTOCOL_CONSTANTS,
    NODE_ANSWERS.nextHead,
    NODE_ANSWERS.includingBlock,
  ]);

  const injection = toNode.find(({ fixture }) => fixture === NODE_ANSWERS.injection);
  const signedHex: unknown = JSON.parse(injection?.body ?? "null");
  if (typeof signedHex !== "string") {
    throw new Error("The injection did not send the operation as a hex string");
  }
  // An Ed25519 signature is the last 64 bytes; the forged operation comes before it.
  const forged = signedHex.slice(0, -128);
  const signature = b58Encode(signedHex.slice(-128), PrefixV2.Ed25519Signature);
  expect(await new LocalForger(PROTOCOL).parse(forged)).toEqual({
    branch: BRANCH,
    contents: [
      {
        kind: "transaction",
        source: FIRST_ACCOUNT,
        fee: FEE_MUTEZ,
        counter: "42",
        gas_limit: "100",
        storage_limit: "0",
        amount: AMOUNT_MUTEZ,
        destination: RECIPIENT,
      },
    ],
  });
  // Signed with the first account's key, under the watermark of an operation.
  expect(verifySignature(forged, FIRST_ACCOUNT_PUBLIC_KEY, signature, new Uint8Array([3]))).toBe(
    true
  );
});

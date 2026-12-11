import { type Page } from "@playwright/test";

import {
  amountField,
  lockScreenHeading,
  sendForm,
  signPage,
  signedInLayout,
  unlock,
} from "../../src/app";
import { expectFullyCataloged } from "../../src/maroniApi";
import { expect, test } from "../../src/test";
import { RECIPIENT } from "../../src/wallet";

// An automation drives the app by name through window.maroniApi, in the built app.

const dispatch = async (page: Page, id: string, input?: unknown) =>
  page.evaluate(async ([commandId, value]) => window.maroniApi.dispatch(commandId, value), [
    id,
    input,
  ] as const);

const activeModal = async (page: Page) => page.evaluate(() => window.maroniApi.state().activeModal);

test("commands navigate the unlocked wallet and open the send form without sending", async ({
  page,
}) => {
  await page.goto("/");
  await expect(lockScreenHeading(page)).toBeVisible();

  // The commands are listed from the start; their code loads on first use.
  expect(await page.evaluate(() => window.maroniApi.commands().map(command => command.id))).toEqual(
    [
      "nav.tokens",
      "nav.nfts",
      "nav.earn",
      "nav.activity",
      "app.status",
      "receive.open",
      "send.open",
      "onboarding.openImport",
      "wallet.lock",
    ]
  );
  expect(await dispatch(page, "nav.activity")).toEqual({
    ok: false,
    code: "EXECUTION_FAILED",
    message: "The wallet is locked.",
  });
  await expect(lockScreenHeading(page)).toBeVisible();

  await unlock(page);
  expect(await dispatch(page, "app.status")).toEqual({
    ok: true,
    data: { screen: "tokens", isLocked: false, network: "mainnet", accountCount: 1 },
  });

  expect(await dispatch(page, "nav.activity")).toEqual({ ok: true, data: { screen: "activity" } });
  await expect(page).toHaveURL(/\/activity$/);
  await expect(signedInLayout(page).getByRole("tab", { name: "Activity" })).toHaveAttribute(
    "aria-current",
    "page"
  );

  expect(await dispatch(page, "send.open", { recipient: RECIPIENT, amount: "12.5" })).toEqual({
    ok: true,
    data: { modal: "send" },
  });
  await expect(sendForm(page)).toBeVisible();
  await expect(amountField(page)).toHaveValue("12.5");
  await expect(sendForm(page).getByTestId("real-address-input-recipient")).toHaveValue(RECIPIENT);
  expect(await activeModal(page)).toBe("send");
  await expectFullyCataloged(page, "send form opened by a command");
  // Nothing was submitted: there is no sign page, and the network guard fails the test if the
  // app asked the node to prepare an operation.
  await expect(signPage(page)).toBeHidden();

  // No dialog opens over another, and input a command does not accept changes nothing.
  expect(await dispatch(page, "receive.open")).toEqual({
    ok: false,
    code: "EXECUTION_FAILED",
    message: "Another dialog is open.",
  });
  expect(await dispatch(page, "nav.tokens", { to: "/earn" })).toMatchObject({
    ok: false,
    code: "INVALID_INPUT",
  });
  expect(await dispatch(page, "wallet.unlock", { password: "anything" })).toMatchObject({
    ok: false,
    code: "UNKNOWN_COMMAND",
  });
  await expect(page).toHaveURL(/\/activity$/);
  await expect(sendForm(page)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(sendForm(page)).toBeHidden();
  await expect.poll(async () => activeModal(page)).toBeNull();

  expect(await dispatch(page, "wallet.lock")).toEqual({ ok: true, data: { locked: true } });
  await expect(lockScreenHeading(page)).toBeVisible();
});

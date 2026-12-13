import { type CDPSession, type Locator, type Page, type TestInfo } from "@playwright/test";
import { formatPkh } from "@maroni/tezos";

import {
  importSeedPhrase,
  lockScreenHeading,
  openSendForm,
  prepareSend,
  signPage,
  signedInLayout,
  unlock,
  unlockError,
} from "../src/app";
import { MAINNET_RPC_HOST } from "../src/mainnet";
import { nodePreparingTransfers } from "../src/mainnetNode";
import { expectFullyCataloged } from "../src/maroniApi";
import { APP_PORT } from "../src/origin";
import { expect, guardedTest } from "../src/test";
import { FIRST_ACCOUNT, PASSWORD, RECIPIENT } from "../src/wallet";

// WebAuthn refuses an IP address as the relying party, and the suite serves the app on
// 127.0.0.1. The same server answers under localhost, which is a secure context like it.
const PASSKEY_ORIGIN = `http://localhost:${APP_PORT}`;

const test = guardedTest(PASSKEY_ORIGIN);
test.use({ baseURL: PASSKEY_ORIGIN });

// Where the web app keeps passkey unlock (packages/state/src/utils/passkeyUnlockStorage.ts) and
// the colour mode the user chose (packages/components/src/ui/ColorModeContext.tsx).
const PASSKEY_UNLOCK_KEY = "maroni:passkey-unlock:v1";
const COLOR_MODE_KEY = "maroni-color-mode";

// The time without use after which Maroni locks, and a minute more
// (packages/state/src/session/idleLock.ts).
const PAST_THE_SESSION = "16:00";

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

type VirtualAuthenticator = { cdp: CDPSession; authenticatorId: string };

/**
 * A platform authenticator that verifies the user and supports PRF, added to this tab through
 * Chromium's WebAuthn domain. Presence is simulated, so every prompt is answered at once.
 */
const addVirtualAuthenticator = async (page: Page): Promise<VirtualAuthenticator> => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable", { enableUI: false });
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      ctap2Version: "ctap2_1",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      hasPrf: true,
      automaticPresenceSimulation: true,
    },
  });
  return { cdp, authenticatorId };
};

const passkeysOf = async ({ cdp, authenticatorId }: VirtualAuthenticator) =>
  (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials;

const passkeyButton = (page: Page) =>
  page.getByRole("button", { name: "Unlock with passkey", exact: true });

const turnOffButton = (page: Page) =>
  page.getByRole("button", { name: "Turn off passkey unlock", exact: true });

const passkeySection = (page: Page) =>
  page.getByTestId("security-panel").getByRole("region", { name: "Passkey unlock" });

const storedPasskeyUnlock = async (page: Page) =>
  page.evaluate(key => localStorage.getItem(key), PASSKEY_UNLOCK_KEY);

// The count of wrong passwords (packages/crypto/src/vault/attemptLimiter.ts).
const storedPasswordAttempts = async (page: Page) =>
  page.evaluate(() => localStorage.getItem("maroni:password-attempts"));

const openMenu = async (page: Page) => {
  await signedInLayout(page).getByRole("button", { name: "Open menu" }).click();
};

const lockFromMenu = async (page: Page) => {
  await openMenu(page);
  await page.getByRole("button", { name: "Lock Maroni", exact: true }).click();
  await expect(lockScreenHeading(page)).toBeVisible();
};

const openPasskeySection = async (page: Page): Promise<Locator> => {
  await openMenu(page);
  await page.getByRole("button", { name: "Security", exact: true }).click();
  const section = passkeySection(page);
  await expect(section).toBeVisible();
  await section.scrollIntoViewIfNeeded();
  return section;
};

const startTurnOn = async (section: Locator): Promise<Locator> => {
  await section.getByRole("button", { name: "Turn on passkey unlock", exact: true }).click();
  const step = section.getByRole("form", { name: "Turn on passkey unlock" });
  await expect(step).toBeVisible();
  // Nothing to continue with until a password is typed.
  await expect(step.getByRole("button", { name: "Continue", exact: true })).toBeDisabled();
  return step;
};

const openTurnOnStep = async (page: Page): Promise<Locator> =>
  startTurnOn(await openPasskeySection(page));

const turnOnWithPassword = async (page: Page) => {
  const step = await openTurnOnStep(page);
  await step.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await step.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(passkeySection(page).getByTestId("passkey-unlock-status")).toHaveText(
    "On in this browser"
  );
};

const failPasskeyPrompt = async (page: Page) => {
  await passkeyButton(page).click();
  await expect(unlockError(page)).toContainText("Use your password");
};

type Theme = "light" | "dark";

const shoot = async (
  page: Page,
  testInfo: TestInfo,
  name: string,
  theme: Theme,
  subject: Locator
) => {
  for (const [width, size] of [
    ["desktop", DESKTOP],
    ["phone", PHONE],
  ] as const) {
    await page.setViewportSize(size);
    await subject.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`passkey-${name}-${theme}-${width}.png`) });
  }
  await page.setViewportSize(DESKTOP);
};

/**
 * Saves screenshots of the screen as it is now, in the light and the dark theme, at desktop and
 * phone width, into this test's output, with `subject` scrolled into view. The theme is read when
 * the app starts: the screen is shot in the theme it has, then the page reloads in the other one
 * and `restore` brings the screen back. The test goes on in that theme.
 */
const capture = async (
  page: Page,
  testInfo: TestInfo,
  name: string,
  { subject, restore }: { subject: Locator; restore: () => Promise<unknown> }
) => {
  const current: Theme =
    (await page.evaluate(() => document.documentElement.dataset["theme"])) === "light"
      ? "light"
      : "dark";
  const other: Theme = current === "light" ? "dark" : "light";
  await shoot(page, testInfo, name, current, subject);
  await page.evaluate(
    ({ key, value }) => {
      localStorage.setItem(key, value);
    },
    { key: COLOR_MODE_KEY, value: other }
  );
  await page.reload();
  await restore();
  await shoot(page, testInfo, name, other, subject);
};

test("a passkey reopens the wallet in this browser, and signing still asks for the password", async ({
  page,
  network,
}, testInfo) => {
  await page.setViewportSize(DESKTOP);
  const authenticator = await addVirtualAuthenticator(page);
  await page.clock.install();
  await importSeedPhrase(page);

  await test.step("unlock with the password", async () => {
    await lockFromMenu(page);
    await expect(passkeyButton(page)).toHaveCount(0);
    await unlock(page);
  });

  await test.step("turn on passkey unlock with the password", async () => {
    const section = await openPasskeySection(page);
    await expect(section.getByTestId("passkey-unlock-status")).toHaveText("Off");
    await expectFullyCataloged(page, "security with passkey unlock");
    await capture(page, testInfo, "1-security-off", {
      subject: section,
      restore: async () => openPasskeySection(page),
    });

    // The section is still open from the capture.
    const step = await startTurnOn(section);
    await expectFullyCataloged(page, "turn on passkey unlock");
    await capture(page, testInfo, "2-turn-on-step", {
      subject: step,
      restore: async () => openTurnOnStep(page),
    });

    await step.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await step.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(passkeySection(page).getByTestId("passkey-unlock-status")).toHaveText(
      "On in this browser"
    );
    const [passkey, ...others] = await passkeysOf(authenticator);
    expect(others).toHaveLength(0);
    expect(passkey?.rpId).toBe("localhost");
    expect(passkey?.isResidentCredential).toBe(false);
    expect(await storedPasskeyUnlock(page)).not.toBeNull();
    await capture(page, testInfo, "3-security-on", {
      subject: section,
      restore: async () => openPasskeySection(page),
    });
  });

  await test.step("the session runs out, and the passkey opens the wallet again", async () => {
    await page.clock.fastForward(PAST_THE_SESSION);
    await expect(lockScreenHeading(page)).toBeVisible();
    await expect(passkeyButton(page)).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeEditable();
    await expectFullyCataloged(page, "lock screen with passkey unlock");
    await capture(page, testInfo, "4-lock-screen-passkey", {
      subject: passkeyButton(page),
      restore: async () => expect(passkeyButton(page)).toBeVisible(),
    });

    await passkeyButton(page).click();
    await expect(signedInLayout(page)).toBeVisible();
    await expect(signedInLayout(page).getByRole("button", { name: "Copy Address" })).toHaveText(
      formatPkh(FIRST_ACCOUNT)
    );
  });

  await test.step("the sign page still asks for the password", async () => {
    network.answer(MAINNET_RPC_HOST, nodePreparingTransfers());
    await openSendForm(page);
    await prepareSend(page, { amount: "1", recipient: RECIPIENT });
    const sign = signPage(page);
    await expect(sign.getByLabel("Password", { exact: true })).toHaveValue("");
    await expect(
      sign.getByRole("button", { name: "Confirm transaction", exact: true })
    ).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(sign).toBeHidden();
  });

  await test.step("a tab the passkey unlocked locks after its session, like any other", async () => {
    await page.clock.fastForward(PAST_THE_SESSION);
    await expect(lockScreenHeading(page)).toBeVisible();
    await expect(passkeyButton(page)).toBeVisible();
    await passkeyButton(page).click();
    await expect(signedInLayout(page)).toBeVisible();
  });

  await test.step("Lock Maroni turns passkey unlock off", async () => {
    await lockFromMenu(page);
    await expect(passkeyButton(page)).toHaveCount(0);
    expect(await storedPasskeyUnlock(page)).toBeNull();
    await capture(page, testInfo, "5-lock-screen-password-only", {
      subject: lockScreenHeading(page),
      restore: async () => expect(lockScreenHeading(page)).toBeVisible(),
    });
  });

  await test.step("a passkey that does not verify the user fails cleanly", async () => {
    await unlock(page);
    await turnOnWithPassword(page);
    await page.clock.fastForward(PAST_THE_SESSION);
    await expect(passkeyButton(page)).toBeVisible();
    const attemptsBefore = await storedPasswordAttempts(page);

    await authenticator.cdp.send("WebAuthn.setUserVerified", {
      authenticatorId: authenticator.authenticatorId,
      isUserVerified: false,
    });
    await failPasskeyPrompt(page);
    await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
    await expect(passkeyButton(page)).toBeEnabled();
    await expect(lockScreenHeading(page)).toBeVisible();
    await expect(turnOffButton(page)).toBeVisible();
    await capture(page, testInfo, "6-lock-screen-passkey-failed", {
      subject: turnOffButton(page),
      restore: async () => failPasskeyPrompt(page),
    });

    // An answer that claims a verification without the user-verified flag fails as cleanly.
    // Chromium refuses it before Maroni's own check of the flag, which the unit tests cover.
    await authenticator.cdp.send("WebAuthn.setUserVerified", {
      authenticatorId: authenticator.authenticatorId,
      isUserVerified: true,
    });
    await authenticator.cdp.send("WebAuthn.setResponseOverrideBits", {
      authenticatorId: authenticator.authenticatorId,
      isBadUV: true,
    });
    await failPasskeyPrompt(page);
    await expect(lockScreenHeading(page)).toBeVisible();
    // A failed passkey unlock is no wrong password, and turns nothing off.
    expect(await storedPasswordAttempts(page)).toBe(attemptsBefore);
    expect(await storedPasskeyUnlock(page)).not.toBeNull();

    // The way out after a failed prompt: no password needed, since it only takes something away.
    await turnOffButton(page).click();
    await expect(passkeyButton(page)).toHaveCount(0);
    await expect(turnOffButton(page)).toHaveCount(0);
    expect(await storedPasskeyUnlock(page)).toBeNull();

    // The password works as before.
    await unlock(page);
  });
});

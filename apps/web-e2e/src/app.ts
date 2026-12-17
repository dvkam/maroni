import { type Locator, type Page, expect } from "@playwright/test";

import { catalogControl, expectFullyCataloged } from "./maroniApi";
import { PASSWORD, SEED_PHRASE } from "./wallet";

type Options = {
  /** Check the catalog of every screen on the way (once per screen across the suite is enough). */
  checkCatalog?: boolean;
  /** Runs after submitting an account and before waiting for completion. */
  afterAccountSubmit?: (() => Promise<void>) | undefined;
};

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

export const welcomeHeading = (page: Page) =>
  page.getByRole("heading", { name: "Welcome to Maroni", exact: true });

export const signedInLayout = (page: Page) => page.getByTestId("signed-in-layout");

/** The lock screen a browser that holds a wallet shows in a tab that is not unlocked. */
export const lockScreenHeading = (page: Page) =>
  page.getByRole("heading", { name: "Welcome back!", exact: true });

/** What the lock screen says about the last password submitted on it; empty before that. */
export const unlockError = (page: Page) =>
  page.getByRole("form", { name: "Unlock wallet" }).getByRole("alert");

/** Enters a password on the lock screen and submits it. */
export const submitPassword = async (page: Page, password: string) => {
  await expect(lockScreenHeading(page)).toBeVisible();
  const field = page.getByLabel("Password", { exact: true });
  // Clearing the field removes the error of the password before, which typing the same password
  // again would not, so an error shown after the submission is about this password.
  await field.clear();
  await expect(unlockError(page)).toHaveText("");
  await field.fill(password);
  await button(page, "Unlock").click();
};

/** Why the lock screen says the tab locked. */
export const lockScreenReason = (page: Page) => page.getByTestId("lock-screen-reason");

/** Unlocks the lock screen with the test password, up to the signed-in app. */
export const unlock = async (page: Page) => {
  await submitPassword(page, PASSWORD);
  await expect(signedInLayout(page)).toBeVisible();
};

export const hasFocusWithin = async (locator: Locator) =>
  locator.evaluate(element => element.contains(document.activeElement));

/** Where the app shows its toasts, which close by themselves after a few seconds. */
export const notifications = (page: Page) =>
  page.getByRole("region", { name: "Notifications", exact: true });

const dialogWithHeading = (page: Page, heading: string) =>
  page.getByRole("dialog").filter({
    has: page.getByRole("heading", { name: heading, exact: true }),
  });

/** The form that sends tez from the current account. */
export const sendForm = (page: Page) => dialogWithHeading(page, "Send");

/** The page that shows a prepared operation and signs it with the password. */
export const signPage = (page: Page) => dialogWithHeading(page, "Confirm Transaction");

/** Opens the send form with the Send button of the account card. */
export const openSendForm = async (page: Page) => {
  await signedInLayout(page)
    .getByTestId("account-buttons")
    .getByRole("button", { name: "Send", exact: true })
    .click();
  await expect(sendForm(page)).toBeVisible();
};

// The recipient field, named by its visible label.
export const recipientField = (page: Page) =>
  sendForm(page).getByRole("textbox", { name: "To", exact: true });

export const amountField = (page: Page) =>
  sendForm(page).getByRole("spinbutton", { name: "Amount", exact: true });

/** The button that prepares the operation and opens the sign page. */
export const previewButton = (page: Page) =>
  sendForm(page).getByRole("button", { name: "Preview", exact: true });

/** Fills in the send form; the recipient field turns into a tile once it holds an address. */
export const fillSendForm = async (
  page: Page,
  { amount, recipient }: { amount: string; recipient: string }
) => {
  await amountField(page).fill(amount);
  await recipientField(page).fill(recipient);
};

/** Fills in the send form and continues to the sign page. */
export const prepareSend = async (page: Page, transfer: { amount: string; recipient: string }) => {
  await fillSendForm(page, transfer);
  await previewButton(page).click();
  await expect(signPage(page)).toBeVisible();
};

/** Enters a password on the sign page and confirms the operation with it. */
export const confirmWithPassword = async (page: Page, password: string) => {
  const sign = signPage(page);
  await sign.getByLabel("Password", { exact: true }).fill(password);
  await sign.getByRole("button", { name: "Confirm transaction", exact: true }).click();
};

/**
 * Imports the fixture seed phrase on the welcome screen of a fresh browser and sets the test
 * password, up to the signed-in app with the browser security tips accepted.
 */
export const importSeedPhrase = async (
  page: Page,
  { checkCatalog = false, afterAccountSubmit }: Options = {}
) => {
  await page.goto("/");
  await expect(welcomeHeading(page)).toBeVisible();
  if (checkCatalog) {
    await expectFullyCataloged(page, "welcome");
  }

  await button(page, "I already have a wallet").click();
  const importDialog = page.getByRole("dialog");
  await expect(importDialog.getByRole("heading", { name: "Import wallet" })).toBeVisible();
  await expect(importDialog.getByRole("tab", { name: "Seed phrase" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  // The form starts at 24 words, the length of the fixture seed phrase.
  await expect(importDialog.getByRole("button", { name: "24 word seed phrase" })).toBeVisible();
  if (checkCatalog) {
    await expectFullyCataloged(page, "seed phrase import");
  }

  // The words are blurred until this overlay is clicked. It is a plain element with a click
  // handler and no role or accessible name, so only the catalog can find it.
  await (await catalogControl(page, "Show seed phrase form")).click();
  for (const [index, word] of SEED_PHRASE.split(" ").entries()) {
    await importDialog.getByRole("textbox", { name: `word #${index + 1}`, exact: true }).fill(word);
  }
  await button(page, "Next").click();

  await expect(page.getByRole("heading", { name: "Almost there" })).toBeVisible();
  if (checkCatalog) {
    await expectFullyCataloged(page, "password setup");
  }
  await page.getByLabel("Set password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password", { exact: true }).fill(PASSWORD);
  await button(page, "Import wallet").click();
  await afterAccountSubmit?.();

  await expect(signedInLayout(page)).toBeVisible();
  await acceptSecurityTips(page, { checkCatalog });
};

// The accounts and their settings (packages/state/src/persistence/webLayout.ts).
const WEB_ACCOUNTS_KEY = "maroni:persist:v1:accounts";

const storedAccountsRecord = async (page: Page) =>
  page.evaluate(key => localStorage.getItem(key), WEB_ACCOUNTS_KEY);

// A new wallet is shown these tips once, shortly after it opens. Returns once the browser has
// saved that they were accepted, so that a later tab of the same browser does not show them.
const acceptSecurityTips = async (page: Page, { checkCatalog = false }: Options) => {
  const tips = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Browser extension security tips" }) });
  await expect(tips).toBeVisible();
  if (checkCatalog) {
    await expectFullyCataloged(page, "browser security tips");
  }
  const proceed = tips.getByRole("button", { name: "Continue", exact: true });
  await expect(proceed).toBeDisabled();
  await tips.getByRole("checkbox", { name: "I understand and accept the risks." }).check();
  // The acceptance is kept in the accounts record, which the app encrypts afresh on every save.
  // Nothing else changes the accounts while the tips are open, so a record that differs from
  // this one was saved after the acceptance.
  const beforeAcceptance = await storedAccountsRecord(page);
  await proceed.click();
  await expect(tips).toBeHidden();
  await expect
    .poll(async () => storedAccountsRecord(page), {
      message: "the accounts record is saved after the tips are accepted",
    })
    .not.toBe(beforeAcceptance);
};

// Where the web app keeps a wallet in the browser: the encrypted state and the wrapped nonce
// under "maroni:*" (packages/state/src/persistence/webLayout.ts, utils/localEncryptionKey.ts),
// the shared session and the time of the last use, also under "maroni:*"
// (packages/state/src/session/idleLock.ts), the older "persist:*" layout, the password attempt
// counter (packages/crypto), and in sessionStorage the nonce of an unlocked tab, the session it
// joined, the reason its lock screen gives, and the deadline tabs unlocked before the idle lock
// kept (apps/web/src/utils/sessionExpiry.ts).
const WALLET_LOCAL_KEY = /^(?:maroni:|persist:|user_requirements_nonce$)/;
const WALLET_SESSION_KEYS = new Set([
  "user_requirements_nonce",
  "maroni:tab-session:v1",
  "maroni:lock-reason",
  "sessionExpiresAt",
]);
// The query cache: balances and history, encrypted with the nonce of the unlocked tab
// (apps/web/src/providers/ReactQueryProvider.tsx,
// packages/state/src/persistence/queryCacheCodec.ts).
const QUERY_CACHE = { database: "maroni-web-query-cache", store: "cache" };

const readStorage = async (page: Page) =>
  page.evaluate(async ({ database, store }) => {
    // Opening a database that does not exist would create it, so look it up first.
    const exists = (await indexedDB.databases()).some(info => info.name === database);
    const cachedRecords = exists
      ? await new Promise<unknown[]>((resolve, reject) => {
          const open = indexedDB.open(database);
          open.addEventListener("error", () => {
            reject(open.error ?? new Error(`Cannot open ${database}`));
          });
          open.addEventListener("success", () => {
            const db = open.result;
            if (!db.objectStoreNames.contains(store)) {
              db.close();
              resolve([]);
              return;
            }
            const all = db.transaction(store).objectStore(store).getAll();
            all.addEventListener("error", () => {
              reject(all.error ?? new Error(`Cannot read ${store}`));
            });
            all.addEventListener("success", () => {
              db.close();
              resolve(all.result);
            });
          });
        })
      : [];
    return {
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
      cachedRecords: cachedRecords.map(record => (typeof record === "string" ? record : "")),
    };
  }, QUERY_CACHE);

/** What the browser holds of a wallet: storage keys, and the number of cached query records. */
export const readWalletStorage = async (page: Page) => {
  const stored = await readStorage(page);
  return {
    local: stored.local.filter(key => WALLET_LOCAL_KEY.test(key)).toSorted(),
    session: stored.session.filter(key => WALLET_SESSION_KEYS.has(key)).toSorted(),
    cachedRecords: stored.cachedRecords.length,
  };
};

/** The records of the query cache, as stored. */
export const readCachedQueryRecords = async (page: Page): Promise<string[]> =>
  (await readStorage(page)).cachedRecords;

/**
 * Waits until the browser holds the wallet, so that a later check that it is gone means
 * something. The app writes its state shortly after a change, not during it.
 */
export const expectWalletStored = async (page: Page) => {
  await expect
    .poll(async () => (await readWalletStorage(page)).local)
    .toEqual(expect.arrayContaining(["maroni:nonce:v1", WEB_ACCOUNTS_KEY]));
};

/** Waits until nothing of the wallet is left in the browser's storage. */
export const expectWalletRemoved = async (page: Page) => {
  await expect
    .poll(async () => readWalletStorage(page))
    .toEqual({ local: [], session: [], cachedRecords: 0 });
};

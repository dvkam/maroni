import { type Locator, type Page, test as base, expect } from "@playwright/test";
import {
  type AccountsState,
  makeSecretKeyAccount,
  makeStore,
  VERSION as stateVersion,
} from "@maroni/state";
import { getOperationsByHash } from "@maroni/tzkt";
import { CustomError } from "@maroni/utils";

import { BASE_URL, TEST_NETWORK, TEST_NETWORKS_STATE } from "./constants";
import { SignPage } from "./pages/SignPage";
import {
  killNode,
  refetch,
  resetBlockchain,
  runDockerCommand,
  topUpAccount,
  waitUntilRefetch,
} from "./utils";

export type SecretKeyAccountInput = {
  label: string;
  secretKey: string;
  password: string;
};

const prepareObjForRedux = (obj: Record<string, unknown>): void => {
  // Without this redux-persist considers the object malformed and overrides it with default state.
  obj["_persist"] = { version: stateVersion, rehydrated: true };

  for (const key of Object.keys(obj)) {
    obj[key] = JSON.stringify(obj[key]);
  }
};

const buildPersistedStorage = (predefinedAccounts?: AccountsState) => {
  const initialState = makeStore().getState();
  const accounts: Record<string, unknown> = {
    ...initialState.accounts,
    ...predefinedAccounts,
  };
  const state: Record<string, unknown> = {
    ...Object.fromEntries(
      Object.entries(initialState).filter(([key]) => key !== "accounts" && key !== "_persist")
    ),
    networks: TEST_NETWORKS_STATE,
  };

  prepareObjForRedux(state);
  prepareObjForRedux(accounts);

  return {
    root: JSON.stringify(state),
    accounts: JSON.stringify(accounts),
  };
};

const getLastAppliedBlock = (): string => {
  const logs = runDockerCommand("logs sync", "pipe").toString().split("\n").reverse();
  for (const log of logs) {
    const matches = log.match(/Applied (\d+) of \d+/);
    if (matches?.[1]) {
      return matches[1];
    }
  }
  throw new CustomError("TZKT sync last applied block not found");
};

export class WalletApp {
  lastOperationHash: string | null = null;
  private seededAccounts: AccountsState | null = null;

  constructor(readonly page: Page) {}

  get modal(): Locator {
    return this.page.locator('section[role="dialog"][id^="chakra-modal"]');
  }

  get drawer(): Locator {
    return this.page.locator('div[role="dialog"][id^="chakra-modal"]');
  }

  private async seedStorageAndOpen(predefinedAccounts?: AccountsState): Promise<void> {
    const persisted = buildPersistedStorage(predefinedAccounts);
    await this.page.addInitScript(({ root, accounts }) => {
      if (window.localStorage.getItem("persist:root") === null) {
        window.localStorage.setItem("persist:root", root);
        window.localStorage.setItem("persist:accounts", accounts);
      }
    }, persisted);
    await this.page.goto(`${BASE_URL}/`);
  }

  async openWelcome(): Promise<void> {
    await this.seedStorageAndOpen();
  }

  async openWithAccounts(inputs: SecretKeyAccountInput[]): Promise<void> {
    const accounts: AccountsState = {
      items: [],
      seedPhrases: {},
      secretKeys: {},
      alerts: {
        isSocialLoginWarningShown: false,
        isExtensionsWarningShown: false,
      },
    };

    for (const input of inputs) {
      const { account, encryptedSecretKey } = await makeSecretKeyAccount({
        label: input.label,
        secretKey: input.secretKey,
        password: input.password,
      });
      accounts.items.push(account);
      accounts.secretKeys[account.address.pkh] = encryptedSecretKey;
    }

    this.seededAccounts = accounts;
    await this.seedStorageAndOpen(accounts);
  }

  async clickButton(buttonName: string): Promise<void> {
    await this.page.getByRole("button", { name: buttonName }).click();
  }

  async fillInput(inputLabel: string, inputValue: string): Promise<void> {
    await this.page.getByLabel(inputLabel, { exact: true }).fill(inputValue);
  }

  async checkCheckbox(checkboxName: string): Promise<void> {
    await this.page.getByText(checkboxName).click();
  }

  async expectOnPage(pageName: string): Promise<void> {
    const route = pageName === "Accounts" ? `${BASE_URL}/#/home` : BASE_URL;
    await this.page.waitForURL(route);
    await expect(this.page.getByRole("heading", { name: pageName, exact: true })).toBeVisible();
  }

  async expectModal(modalTitle: string): Promise<void> {
    await expect(this.modal.getByRole("heading", { name: modalTitle, exact: false })).toBeVisible();

    if (modalTitle === "Operation Submitted") {
      const href = await this.modal
        .getByRole("link", { name: "View in TzKT" })
        .getAttribute("href");
      this.lastOperationHash = href?.split("/").at(-1) ?? null;
    }
  }

  async closeModal(): Promise<void> {
    await this.modal.getByRole("button", { name: "Close", exact: true }).click();
    await expect(this.modal).not.toBeAttached();
  }

  async closeDrawer(): Promise<void> {
    await this.page.getByTestId("close-drawer-button").click();
    await expect(this.drawer).not.toBeAttached();
  }

  async signTransaction(password: string): Promise<void> {
    await new SignPage(this.page, password).sign();
  }

  async waitForTzktUpdates(): Promise<void> {
    if (this.lastOperationHash) {
      const hash = this.lastOperationHash;
      await expect
        .poll(
          async () => {
            const operations = await getOperationsByHash(hash, TEST_NETWORK);
            return (
              operations.length > 0 &&
              operations.every(op => !("status" in op) || op.status === "applied")
            );
          },
          { timeout: 60_000, intervals: [1000] }
        )
        .toBe(true);
      return;
    }

    // Wait for 2 blocks to be applied
    for (let i = 0; i < 2; i++) {
      const previous = getLastAppliedBlock();
      await expect
        .poll(() => getLastAppliedBlock(), { timeout: 60_000, intervals: [100] })
        .not.toBe(previous);
    }
  }

  async refetch(inBackground = false): Promise<void> {
    await refetch(this.page, inBackground);
  }

  async waitUntilNextRefetch(): Promise<void> {
    await waitUntilRefetch(this.page);
  }

  async topUp(accountLabel: string, amount: string): Promise<void> {
    const pkh = this.seededAccounts?.items.find(acc => acc.label === accountLabel)?.address.pkh;
    if (!pkh) {
      throw new CustomError(`Seeded account not found: ${accountLabel}`);
    }
    await topUpAccount(pkh, amount);
  }

  async expectToast(toastMessage: string): Promise<void> {
    await expect(this.page.getByRole("status").getByText(toastMessage)).toBeVisible();
  }
}

type TestFixtures = {
  useBlockchain: boolean;
  wallet: WalletApp;
};

type WorkerFixtures = {
  _sandbox: void;
};

export const test = base.extend<TestFixtures, WorkerFixtures>({
  useBlockchain: [true, { option: true }],

  _sandbox: [
    async ({ browserName: _browserName }, provide) => {
      const cleanup = () => {
        killNode();
      };
      process.on("SIGINT", cleanup);
      try {
        await provide();
      } finally {
        process.off("SIGINT", cleanup);
        killNode();
      }
    },
    { scope: "worker", auto: true },
  ],

  wallet: async ({ page, useBlockchain }, provide) => {
    if (useBlockchain) {
      resetBlockchain();
    }
    if (process.env["PRINT_BROWSER_LOGS"]) {
      page.on("console", msg => console.log("PAGE LOG:", msg.text()));
    }
    await provide(new WalletApp(page));
  },
});

export { expect };

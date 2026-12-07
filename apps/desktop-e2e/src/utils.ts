import { type StdioOptions, execSync } from "node:child_process";

import { type Page, expect } from "@playwright/test";
import { BLOCK_TIME, type RawPkh } from "@maroni/tezos";
import { getAccounts } from "@maroni/tzkt";

import { TEST_NETWORK, WORKER_ID } from "./constants";

export const runDockerCommand = (command: string, stdio: StdioOptions = "ignore") =>
  execSync(`docker compose ${command}`, {
    stdio,
    env: {
      COMPOSE_PROJECT_NAME: `maroni-e2e-${WORKER_ID}`,
      TEST_PARALLEL_INDEX: WORKER_ID,
      ...process.env,
    },
    encoding: "utf-8",
  });

const startNode = () => {
  try {
    runDockerCommand("up --wait --wait-timeout 120");
  } catch (e) {
    runDockerCommand("logs", "inherit");
    killNode();
    throw e;
  }
};

export const killNode = () => {
  runDockerCommand("kill");
  try {
    runDockerCommand("down");
  } catch (_) {
    /* empty */
  }
};

// Reset the local Tezos sandbox and TzKT indexer before tests that interact
// with the chain so each test starts from clean state (~15s per reset).
export const resetBlockchain = () => {
  killNode();
  startNode();
};

export const topUpAccount = async (account: RawPkh, tez: string) => {
  let accountInfo = await getAccounts([account], TEST_NETWORK);
  const prevBalance = accountInfo[0]?.balance;

  // alice is a bootstrapped account on tezbox with lots of Tez
  runDockerCommand(
    `exec -T tezos_node octez-client --wait none transfer ${tez} from alice to ${account} --burn-cap 1`
  );

  // wait until the balance has updated
  await expect
    .poll(
      async () => {
        accountInfo = await getAccounts([account], TEST_NETWORK);
        return accountInfo[0]?.balance;
      },
      { timeout: BLOCK_TIME * 2, intervals: [500] }
    )
    .not.toBe(prevBalance);
};

export const waitUntilRefetch = async (page: Page) =>
  runAndWaitUntilRefetch(page, async () => Promise.resolve());

export const refetch = async (page: Page, force = false) =>
  runAndWaitUntilRefetch(page, async () => page.getByTestId("refetch-button").click({ force }));

const getLastTimeUpdated = (): string | null => {
  const queryClient: unknown = Reflect.get(window, "queryClient");
  if (typeof queryClient !== "object" || queryClient === null) {
    return null;
  }
  const getQueryData: unknown = Reflect.get(queryClient, "getQueryData");
  if (typeof getQueryData !== "function") {
    return null;
  }
  const pollingStatus: unknown = Reflect.apply(getQueryData, queryClient, [["pollingStatus"]]);
  if (typeof pollingStatus !== "object" || pollingStatus === null) {
    return null;
  }
  const lastTimeUpdated: unknown = Reflect.get(pollingStatus, "lastTimeUpdated");
  return typeof lastTimeUpdated === "string" ? lastTimeUpdated : null;
};

const runAndWaitUntilRefetch = async (page: Page, action: () => Promise<void>) => {
  const prevTimeUpdated = await page.evaluate(getLastTimeUpdated);

  await action();

  await expect
    .poll(async () => page.evaluate(getLastTimeUpdated), {
      timeout: BLOCK_TIME + 1000,
      intervals: [100],
    })
    .not.toBe(prevTimeUpdated);
};

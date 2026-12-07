import { type StdioOptions, execSync } from "child_process";

import { type Page } from "@playwright/test";
import { type RawPkh } from "@maroni/tezos";
import { getAccounts } from "@maroni/tzkt";

import { TEST_NETWORK } from "./constants";

export const runDockerCommand = (command: string, stdio: StdioOptions = "ignore") =>
  execSync(`docker compose ${command}`, {
    stdio,
    env: {
      COMPOSE_PROJECT_NAME: process.env["CUCUMBER_WORKER_ID"],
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

// this should be called before each test that uses the blockchain/indexer
// we need to make sure that each test has a clean state
// such tests should be run sequentially to avoid conflicts/race conditions/etc.
// this thing takes ~15 secs to run so it should be used only when necessary
// if the test doesn't involve any blockchain/indexer interaction then do not call this function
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
  let currBalance = prevBalance;
  while (prevBalance === currBalance) {
    accountInfo = await getAccounts([account], TEST_NETWORK);
    currBalance = accountInfo[0]?.balance;
  }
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

  // wait until the lastTimeUpdated has changed
  return new Promise(resolve => {
    const interval = setInterval(() => {
      page
        .evaluate(getLastTimeUpdated)
        .then(currTimeUpdated => {
          if (currTimeUpdated !== prevTimeUpdated) {
            clearInterval(interval);
            resolve(undefined);
          }
        })
        .catch(() => {});
    }, 100);
  });
};

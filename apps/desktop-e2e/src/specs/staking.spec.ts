import { DEFAULT_ACCOUNTS } from "../constants";
import { expect, test } from "../fixtures";
import { AccountDrawerPage } from "../pages/AccountDrawerPage";
import { AccountsPage } from "../pages/AccountsPage";
import { AddressPillPage } from "../pages/AddressPillPage";
import { runDockerCommand } from "../utils";

const ALICE_ACCOUNT = {
  label: "Alice",
  secretKey: "edsk3QoqBuvdamxouPhin7swCvkQNgq4jP5KZPbwWNnwdZpSpJiEbq",
  password: "Qwerty123123!23vcxz",
};

const setBakerDelegationParameters = (baker: string, params: Record<string, string>) => {
  const args = Object.entries(params)
    .map(([key, value]) => `--${key} ${value}`)
    .join(" ");
  runDockerCommand(`exec -T tezos_node octez-client set delegate parameters for ${baker} ${args}`);
};

const waitUntilNoPendingStakingParameters = async (baker: string) => {
  const bakerAddress = DEFAULT_ACCOUNTS[baker]!.pkh;
  const command =
    "exec -T tezos_node octez-client rpc get " +
    `chains/main/blocks/head/context/delegates/${bakerAddress}/pending_staking_parameters`;

  await expect
    .poll(
      () => {
        const pending: unknown = JSON.parse(runDockerCommand(command, "pipe"));
        return Array.isArray(pending) ? pending.length : -1;
      },
      { timeout: 120_000, intervals: [5000] }
    )
    .toBe(0);
};

test.describe("Staking", () => {
  test("delegates to a baker", async ({ wallet }) => {
    const { page } = wallet;
    const accountsPage = new AccountsPage(page);
    const drawerPage = new AccountDrawerPage(page);

    await wallet.openWithAccounts([ALICE_ACCOUNT]);
    await wallet.expectOnPage("Accounts");

    await accountsPage.openAccountDrawer("Alice");
    await drawerPage.delegateTo("baker1");
    await wallet.expectModal("Operation Submitted");

    await wallet.closeModal();
    await wallet.waitForTzktUpdates();
    await wallet.refetch(true);

    await expect(drawerPage.delegationStatus).toHaveText(/Active/);
    await expect(new AddressPillPage(drawerPage.baker).address).toHaveText(
      DEFAULT_ACCOUNTS["baker1"]!.pkh
    );

    await wallet.closeDrawer();
    const { delegationStatus } = await accountsPage.getAccountInfo("Alice");
    expect(delegationStatus).toBe(true);
  });

  test("undelegates from a baker", async ({ wallet }) => {
    const { page } = wallet;
    const accountsPage = new AccountsPage(page);
    const drawerPage = new AccountDrawerPage(page);

    await wallet.openWithAccounts([ALICE_ACCOUNT]);
    await wallet.expectOnPage("Accounts");

    await accountsPage.openAccountDrawer("Alice");
    await drawerPage.delegateTo("baker1");
    await wallet.expectModal("Operation Submitted");

    await wallet.closeModal();
    await wallet.waitForTzktUpdates();
    await wallet.refetch(true);

    await drawerPage.openTab("Earn");
    await drawerPage.undelegate();
    await wallet.expectModal("Operation Submitted");

    await wallet.closeModal();
    await wallet.waitForTzktUpdates();
    await wallet.refetch(true);

    await expect(drawerPage.delegationStatus).toHaveText(/Inactive/);

    await wallet.closeDrawer();
    const { delegationStatus } = await accountsPage.getAccountInfo("Alice");
    expect(delegationStatus).toBe(false);
  });

  test("stakes to a baker", async ({ wallet }) => {
    const { page } = wallet;
    const accountsPage = new AccountsPage(page);
    const drawerPage = new AccountDrawerPage(page);

    await wallet.openWithAccounts([ALICE_ACCOUNT]);
    await wallet.expectOnPage("Accounts");

    setBakerDelegationParameters("baker1", {
      "limit-of-staking-over-baking": "5",
      "edge-of-baking-over-staking": "0.15",
    });

    await accountsPage.openAccountDrawer("Alice");
    await drawerPage.delegateTo("baker1");
    await wallet.expectModal("Operation Submitted");

    await wallet.waitForTzktUpdates();
    await wallet.closeModal();
    await wallet.closeDrawer();
    await wallet.refetch();

    const { delegationStatus } = await accountsPage.getAccountInfo("Alice");
    expect(delegationStatus).toBe(true);

    await accountsPage.openAccountDrawer("Alice");
    await expect(drawerPage.delegationStatus).toHaveText(/Active/);
    await expect(new AddressPillPage(drawerPage.baker).address).toHaveText(
      DEFAULT_ACCOUNTS["baker1"]!.pkh
    );

    await waitUntilNoPendingStakingParameters("baker1");
    await drawerPage.stake(100);
    await wallet.expectModal("Operation Submitted");

    await wallet.closeModal();
    await wallet.waitForTzktUpdates();
    await wallet.refetch(true);
  });
});

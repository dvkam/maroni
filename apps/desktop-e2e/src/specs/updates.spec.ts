import { expect, test } from "../fixtures";
import { AccountsPage } from "../pages/AccountsPage";

const ACCOUNT_1 = {
  label: "Account 1",
  secretKey: "spsk2jm29sHC99HDi64VBpSwEMZRQ7WfHdvQPVMZCkyWyR4spBrtRW",
  password: "Qwerty123123!23vcxz",
};

test.describe("Automatic updates", () => {
  test("updates account and total balance when topped up", async ({ wallet }) => {
    const accountsPage = new AccountsPage(wallet.page);

    await wallet.openWithAccounts([ACCOUNT_1]);
    await wallet.expectOnPage("Accounts");

    await wallet.topUp("Account 1", "1.123");
    await wallet.waitUntilNextRefetch();

    const { balance } = await accountsPage.getAccountInfo("Account 1");
    expect(balance).toEqual("1.123000 XTZ");
    expect(await accountsPage.getTotalBalance()).toEqual("1.123000 XTZ");
  });
});

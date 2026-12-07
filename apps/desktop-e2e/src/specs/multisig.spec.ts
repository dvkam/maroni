import { formatPkh } from "@maroni/tezos";

import { expect, test } from "../fixtures";
import { CreateMultisigPage } from "../pages/CreateMultisigPage";

const ALICE_ACCOUNT = {
  label: "Alice",
  secretKey: "edsk3QoqBuvdamxouPhin7swCvkQNgq4jP5KZPbwWNnwdZpSpJiEbq",
  password: "Qwerty123123!23vcxz",
};

test.describe("Multisig Account Creation", () => {
  test("creates a multisig account", async ({ wallet }) => {
    const { page } = wallet;

    await wallet.openWithAccounts([ALICE_ACCOUNT]);
    await wallet.expectOnPage("Accounts");

    await wallet.clickButton("Create New Multisig");
    await wallet.expectModal("Account Name");

    await wallet.fillInput("Account Name", "My Multisig Account");
    await wallet.clickButton("Continue");
    await wallet.expectModal("Select Approvers");

    const signers = ["Alice", "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h"];
    const multisigPage = new CreateMultisigPage(page);
    for (const [index, signer] of signers.entries()) {
      await multisigPage.setApprover(index, signer);
    }

    await wallet.fillInput("Min No. of approvals:", "1");
    await wallet.clickButton("Review");

    await wallet.expectModal("Review & Submit");
    await expect(page.getByTestId("contract-name")).toContainText("My Multisig Account");
    await expect(page.getByTestId(/approver-/)).toHaveCount(signers.length);

    const approvers = page.getByTestId("approvers");
    for (const signer of signers) {
      await expect(
        approvers
          .getByText(signer, { exact: true })
          .or(approvers.getByText(formatPkh(signer), { exact: true }))
      ).toBeVisible();
    }

    await expect(page.getByTestId("threshold")).toContainText(`1 out of ${signers.length}`);

    await wallet.signTransaction(ALICE_ACCOUNT.password);
    await wallet.expectModal("Operation Submitted");

    await wallet.closeModal();
    await wallet.waitForTzktUpdates();
    await wallet.refetch();
  });
});

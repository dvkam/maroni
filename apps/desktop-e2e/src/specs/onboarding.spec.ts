import path from "node:path";

import { mnemonic1 as existingSeedphrase } from "@maroni/test-utils";
import { DEFAULT_DERIVATION_PATH_TEMPLATE } from "@maroni/tezos";

import { type WalletApp, expect, test } from "../fixtures";
import { AccountGroupBuilder } from "../helpers/AccountGroup";
import { v2BackedupAccountGroups } from "../helpers/backedupAccountGroups";
import { AccountsPage } from "../pages/AccountsPage";

const PASSWORD = "Qwerty123123!23vcxz";
// The password the seed phrases in V2Backup.json are encrypted with.
const V2_BACKUP_PASSWORD = "123123123";
const ALICE_SECRET_KEY = "edsk3QoqBuvdamxouPhin7swCvkQNgq4jP5KZPbwWNnwdZpSpJiEbq";

const SEED_PHRASE_CASES = [
  { accountName: "", derivationPath: "Default" },
  { accountName: "", derivationPath: "44'/1729'/?'/0'/0'" },
  { accountName: "TestAccount", derivationPath: "Default" },
  { accountName: "TestAccount", derivationPath: "44'/1729'/?'/0'/0'" },
] as const;

const expectOnboardingPage = async (wallet: WalletApp, heading: string) => {
  await expect(wallet.page.getByRole("heading", { name: heading })).toBeVisible();
};

const acceptTermsAndContinue = async (wallet: WalletApp) => {
  await wallet.openWelcome();
  await wallet.clickButton("Get started");
  await expectOnboardingPage(wallet, "Accept to Continue");

  await wallet.checkCheckbox("I confirm that I have read");
  await wallet.clickButton("Continue");
  await expectOnboardingPage(wallet, "Connect or Create Account");
};

const selectDerivationPath = async (
  wallet: WalletApp,
  builder: AccountGroupBuilder,
  derivationPath: string
) => {
  if (derivationPath === "Default") {
    builder.setDerivationPathTemplate(DEFAULT_DERIVATION_PATH_TEMPLATE.value);
    return;
  }
  await wallet.page.getByTestId("select-input").click();
  await wallet.page.getByTestId("select-options").getByText(derivationPath).click();
  builder.setDerivationPathTemplate(derivationPath);
};

const finishMnemonicOnboarding = async (
  wallet: WalletApp,
  builder: AccountGroupBuilder,
  accountName: string,
  derivationPath: string
) => {
  await expectOnboardingPage(wallet, "Name Your Account");
  await wallet.fillInput("Account name", accountName);
  builder.setAllAccountNames(accountName);
  await wallet.clickButton("Continue");

  await expectOnboardingPage(wallet, "Derivation Path");
  await selectDerivationPath(wallet, builder, derivationPath);
  await wallet.clickButton("Continue");

  await expectOnboardingPage(wallet, "Maroni Master Password");
  await wallet.fillInput("Password", PASSWORD);
  await wallet.fillInput("Confirm Password", PASSWORD);
  await wallet.clickButton("Submit");

  await wallet.expectOnPage("Accounts");
  await wallet.expectToast("Account successfully created!");
  await new AccountsPage(wallet.page).checkAccountGroup(await builder.build());
};

const enterExistingSeedphrase = async (wallet: WalletApp, builder: AccountGroupBuilder) => {
  const words = existingSeedphrase.split(" ");
  builder.setSeedPhrase(words);
  for (let i = 0; i < 24; i++) {
    await wallet.page.getByRole("textbox").nth(i).fill(words[i]!);
  }
};

test.describe("User Onboarding", () => {
  for (const { accountName, derivationPath } of SEED_PHRASE_CASES) {
    const label = `name="${accountName || "(default)"}" derivation="${derivationPath}"`;

    test(`creates a new seed phrase account (${label})`, async ({ wallet }) => {
      await acceptTermsAndContinue(wallet);

      const builder = new AccountGroupBuilder("mnemonic", 1);
      await wallet.clickButton("Create a new Account");
      await expectOnboardingPage(wallet, "Important Notice");

      await wallet.clickButton("I understand");
      await expectOnboardingPage(wallet, "Record Seed Phrase");

      await wallet.clickButton("Show seed phrase");
      const words: string[] = [];
      for (let i = 0; i < 24; i++) {
        words.push(await wallet.page.getByTestId(`mnemonic-word-${i}`).innerText());
      }
      builder.setSeedPhrase(words);

      await wallet.clickButton("OK, I've recorded it");
      await expectOnboardingPage(wallet, "Verify Seed Phrase");

      for (let i = 0; i < 5; i++) {
        const wordIndex =
          Number(await wallet.page.getByTestId("mnemonic-index").nth(i).innerText()) - 1;
        await wallet.page.getByRole("textbox").nth(i).fill(builder.getSeedPhrase()[wordIndex]!);
      }
      await wallet.clickButton("Continue");

      await finishMnemonicOnboarding(wallet, builder, accountName, derivationPath);
    });

    test(`creates an account with existing seedphrase (${label})`, async ({ wallet }) => {
      await acceptTermsAndContinue(wallet);

      const builder = new AccountGroupBuilder("mnemonic", 1);
      await wallet.clickButton("I already have a wallet");
      await expectOnboardingPage(wallet, "Connect or Import Account");

      await wallet.clickButton("Import with Seed Phrase");
      await expectOnboardingPage(wallet, "Import Seed Phrase");

      await enterExistingSeedphrase(wallet, builder);
      await wallet.clickButton("Continue");

      await finishMnemonicOnboarding(wallet, builder, accountName, derivationPath);
    });

    test(`creates an account with existing seedphrase through create new page (${label})`, async ({
      wallet,
    }) => {
      await acceptTermsAndContinue(wallet);

      const builder = new AccountGroupBuilder("mnemonic", 1);
      await wallet.clickButton("Create a new Account");
      await expectOnboardingPage(wallet, "Important Notice");

      await wallet.clickButton("I already have a Seed Phrase");
      await expectOnboardingPage(wallet, "Import Seed Phrase");

      await enterExistingSeedphrase(wallet, builder);
      await wallet.clickButton("Continue");

      await finishMnemonicOnboarding(wallet, builder, accountName, derivationPath);
    });
  }

  for (const accountName of ["", "TestAccount"]) {
    test(`imports existing secret key account (name="${accountName || "(default)"}")`, async ({
      wallet,
    }) => {
      await acceptTermsAndContinue(wallet);

      const builder = new AccountGroupBuilder("secret_key", 1);
      await wallet.clickButton("I already have a wallet");
      await expectOnboardingPage(wallet, "Connect or Import Account");

      await wallet.clickButton("Import with Secret Key");
      await expectOnboardingPage(wallet, "Insert Secret Key");

      await wallet.fillInput("Secret Key", ALICE_SECRET_KEY);
      await builder.setSecretKey(ALICE_SECRET_KEY);
      await wallet.clickButton("Continue");

      await expectOnboardingPage(wallet, "Name Your Account");
      await wallet.fillInput("Account name", accountName);
      builder.setAllAccountNames(accountName);
      await wallet.clickButton("Continue");

      await expectOnboardingPage(wallet, "Maroni Master Password");
      await wallet.fillInput("Password", PASSWORD);
      await wallet.fillInput("Confirm Password", PASSWORD);
      await wallet.clickButton("Submit");

      await wallet.expectOnPage("Accounts");
      await wallet.expectToast("Account successfully created!");
      await new AccountsPage(wallet.page).checkAccountGroup(await builder.build());
    });
  }

  test("imports a backup file (V2Backup.json)", async ({ wallet }) => {
    await acceptTermsAndContinue(wallet);

    await wallet.clickButton("I already have a wallet");
    await expectOnboardingPage(wallet, "Connect or Import Account");

    await wallet.clickButton("Restore from Backup");
    await expectOnboardingPage(wallet, "Restore from Backup");

    const fileChooserPromise = wallet.page.waitForEvent("filechooser");
    await wallet.page.getByTestId("file-input").click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(
      path.resolve(__dirname, "../../../../packages/test-utils/src/fixtures/backups/V2Backup.json")
    );

    // A plain file of an earlier version is restored as it is, and the app reloads to the lock
    // screen, which encrypts it with the password its seed phrases have.
    await wallet.clickButton("Import Wallet");
    await expect(
      wallet.page.getByText(
        "Maroni now encrypts your whole wallet on this computer. Enter your password to encrypt it and open it."
      )
    ).toBeVisible();
    await wallet.unlock(V2_BACKUP_PASSWORD);
    await wallet.expectOnPage("Accounts");

    const expectedGroups = await v2BackedupAccountGroups();
    const accountsPage = new AccountsPage(wallet.page);
    for (const expectedGroup of expectedGroups) {
      await accountsPage.checkAccountGroup(expectedGroup);
    }
  });
});

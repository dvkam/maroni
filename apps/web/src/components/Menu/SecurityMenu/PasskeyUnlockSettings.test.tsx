import { mockMnemonicAccount, mockSocialAccount } from "@maroni/core";
import { createPasskeyUnlock, decrypt } from "@maroni/crypto";
import {
  type MaroniStore,
  PASSKEY_UNLOCK_KEY,
  WRAPPED_NONCE_KEY,
  accountsActions,
  addTestAccount,
  makeStore,
  unlockOrCreateUserNonce,
} from "@maroni/state";
import {
  type FakePasskeyAuthenticator,
  createManualClock,
  encryptedMnemonic1,
} from "@maroni/test-utils";

import { SecurityMenu } from "./SecurityMenu";
import { renderInDrawer, screen, userEvent, waitFor, within } from "../../../testUtils";
import { browserPasskeyAuthenticator } from "../../../utils/passkeyAuthenticator";

vi.mock("../../../utils/passkeyAuthenticator", async () => {
  const { createFakePasskeyAuthenticator } = await import("@maroni/test-utils");
  return { browserPasskeyAuthenticator: createFakePasskeyAuthenticator() };
});

vi.mock("../../../utils/lockWallet", () => ({ lockWallet: vi.fn() }));

const passkeys = browserPasskeyAuthenticator as unknown as FakePasskeyAuthenticator;

// The fixture seed phrase is encrypted with this password.
const PASSWORD = "123123123";
const account = mockMnemonicAccount(0);

// The default account's seed phrase, which the stored key is wrapped with. Decrypted once: the
// key derivation is slow on purpose.
let secret: string;
beforeAll(async () => {
  secret = await decrypt(encryptedMnemonic1, PASSWORD);
});

let store: MaroniStore;
let sessionKey: string;

// A wallet stored in this browser and unlocked in this tab with its password.
beforeEach(async () => {
  Object.assign(passkeys.settings, { verifiesUser: true, prf: true, prfOnCreate: true });
  for (const calls of Object.values(passkeys.calls)) {
    calls.length = 0;
  }
  store = makeStore();
  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: account.seedFingerPrint,
      encryptedMnemonic: encryptedMnemonic1,
      accounts: [account],
    })
  );
  store.dispatch(accountsActions.setDefaultAccount());
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
  sessionKey = await unlockOrCreateUserNonce(secret);
});

// A browser with WebAuthn in a secure context.
const supportPasskeys = () => {
  vi.stubGlobal("PublicKeyCredential", vi.fn());
  vi.stubGlobal("isSecureContext", true);
  Object.defineProperty(navigator, "credentials", { value: {}, configurable: true });
};

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "credentials");
});

const turnedOnBefore = async () => {
  localStorage.setItem(
    PASSKEY_UNLOCK_KEY,
    await createPasskeyUnlock({
      authenticator: passkeys,
      secret: sessionKey,
      binding: localStorage.getItem(WRAPPED_NONCE_KEY) ?? "",
    })
  );
  passkeys.calls.create.length = 0;
};

const renderMenu = async () => {
  await renderInDrawer(<SecurityMenu clock={createManualClock(Date.now())} />, store);
};

const section = (name: string) => screen.getByRole("region", { name });
const statement = (title: string) => screen.getByText(title).parentElement!;
const status = () => screen.getByTestId("passkey-unlock-status");

describe("Passkey unlock in the Security menu", () => {
  it("says it is off, what it would do, and what still needs the password", async () => {
    supportPasskeys();
    await renderMenu();

    const passkey = section("Passkey unlock");
    expect(status()).toHaveTextContent("Off");
    expect(within(passkey).getByText("It reopens Maroni in this browser")).toBeVisible();
    expect(statement("Signing still needs your password")).toHaveTextContent(
      "Sending, signing and changing your password ask for it as before."
    );
    expect(statement("Lock Maroni turns it off")).toHaveTextContent(
      "Closing the tab and the lock after 30 minutes don't."
    );
    expect(within(passkey).getByRole("button", { name: "Turn on passkey unlock" })).toBeVisible();
    // The statements elsewhere in the panel, as they are with it off.
    expect(screen.getByText("No fingerprint, face or passkey unlock here")).toBeVisible();
    expect(statement("The rest of your wallet is encrypted too")).not.toHaveTextContent("passkey");
    expect(statement("Lock Maroni locks this tab now")).not.toHaveTextContent("passkey");
  });

  it("turns on only with the right password, which it checks first", async () => {
    supportPasskeys();
    const user = userEvent.setup();
    await renderMenu();
    await user.click(screen.getByRole("button", { name: "Turn on passkey unlock" }));

    const form = screen.getByRole("form", { name: "Turn on passkey unlock" });
    expect(within(form).getByRole("button", { name: "Continue" })).toBeDisabled();
    await user.type(within(form).getByLabelText("Password"), "not the password");
    await user.click(within(form).getByRole("button", { name: "Continue" }));

    await waitFor(() =>
      expect(within(form).getByLabelText("Password")).toHaveAccessibleDescription("Wrong password.")
    );
    expect(passkeys.calls.create).toHaveLength(0);
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(status()).toHaveTextContent("Off");

    await user.clear(within(form).getByLabelText("Password"));
    await user.type(within(form).getByLabelText("Password"), PASSWORD);
    await user.click(within(form).getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(status()).toHaveTextContent("On in this browser"));
    expect(passkeys.calls.create).toHaveLength(1);
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).not.toBeNull();
    const turnOff = screen.getByRole("button", { name: "Turn off passkey unlock" });
    await waitFor(() => expect(turnOff).toHaveFocus());
  });

  it("says what changes while it is on, and that the passkey stays in the passkey manager", async () => {
    supportPasskeys();
    await turnedOnBefore();
    await renderMenu();

    expect(status()).toHaveTextContent("On in this browser");
    expect(
      screen.getByText("The passkey itself stays in your passkey manager, where you can delete it.")
    ).toBeVisible();
    expect(statement("A passkey only reopens the wallet")).toHaveTextContent(
      "Your seed phrases and secret keys stay encrypted with your password alone"
    );
    expect(
      screen.queryByText("No fingerprint, face or passkey unlock here")
    ).not.toBeInTheDocument();
    expect(statement("The rest of your wallet is encrypted too")).toHaveTextContent(
      "a second copy is stored locked with your passkey"
    );
    expect(statement("A few things stay readable")).toHaveTextContent("your passkey's ID");
    expect(statement("Lock Maroni locks this tab now")).toHaveTextContent(
      "turns off passkey unlock"
    );
    expect(statement("A backup file is a copy of this browser's wallet")).toHaveTextContent(
      "Passkey unlock is not in it."
    );
  });

  it("turns off without a password and tells the passkey manager", async () => {
    supportPasskeys();
    await turnedOnBefore();
    const user = userEvent.setup();
    await renderMenu();

    await user.click(screen.getByRole("button", { name: "Turn off passkey unlock" }));

    await waitFor(() => expect(status()).toHaveTextContent("Off"));
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(passkeys.calls.forget).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Turn on passkey unlock" })).toHaveFocus()
    );
  });

  it("stores nothing and says so when the passkey turns out to have no PRF", async () => {
    supportPasskeys();
    passkeys.settings.prf = false;
    const wrappedKey = localStorage.getItem(WRAPPED_NONCE_KEY);
    const user = userEvent.setup();
    await renderMenu();
    await user.click(screen.getByRole("button", { name: "Turn on passkey unlock" }));

    await user.type(screen.getByLabelText("Password"), PASSWORD);
    await user.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() =>
      expect(screen.getByTestId("passkey-unlock-error")).toHaveTextContent(
        "This browser or this passkey can't do passkey unlock, so it stays off."
      )
    );
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBe(wrappedKey);
    expect(status()).toHaveTextContent("Off");
  });

  it("only says that a browser without passkeys can't use it", async () => {
    await renderMenu();

    const passkey = section("Passkey unlock");
    expect(within(passkey).getByText("This browser can't use passkey unlock")).toBeVisible();
    expect(within(passkey).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("No fingerprint, face or passkey unlock here")).toBeVisible();
  });

  it("is not offered for a wallet that unlocks with a social sign-in", async () => {
    supportPasskeys();
    store = makeStore();
    addTestAccount(store, mockSocialAccount(0));
    store.dispatch(accountsActions.setDefaultAccount());
    await renderMenu();

    const passkey = section("Passkey unlock");
    expect(
      within(passkey).getByText("Passkey unlock is for wallets with a password")
    ).toBeVisible();
    expect(within(passkey).queryByRole("button")).not.toBeInTheDocument();
  });

  it("is left out where the menu offers no Lock Maroni", async () => {
    supportPasskeys();
    store.dispatch(accountsActions.setIsVerified({ pkh: account.address.pkh, isVerified: false }));
    await renderMenu();

    expect(screen.queryByRole("region", { name: "Passkey unlock" })).not.toBeInTheDocument();
    expect(screen.getByText("No fingerprint, face or passkey unlock here")).toBeVisible();
  });
});

import {
  ATTEMPT_WAITS,
  PASSWORD_ATTEMPTS_STORAGE_KEY,
  PASSWORD_KEY_DERIVATION,
} from "@maroni/crypto";
import { mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, accountsActions, addTestAccount, makeStore } from "@maroni/state";
import { createManualClock } from "@maroni/test-utils";

import { SecuritySettings } from "./SecuritySettings";
import { ChangePasswordForm } from "../../components/ChangePassword/ChangePasswordForm";
import {
  act,
  dynamicModalContextMock,
  render,
  screen,
  userEvent,
  waitFor,
  within,
} from "../../mocks/testUtils";
import { vault } from "../../vault/appVault";

const START = Date.parse("2026-01-01T10:00:00.000Z");
const MINUTE = 60_000;

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  const account = mockMnemonicAccount(0);
  addTestAccount(store, account);
  // A stored seed phrase is what makes the wallet ask for an existing password. Nothing here
  // decrypts it.
  store.dispatch(
    accountsActions.setEncryptedSecrets({
      seedPhrases: { [account.seedFingerPrint]: { iv: "00", salt: "00", data: "00" } },
      secretKeys: {},
    })
  );
});

// The count of wrong passwords, as the attempt limiter stores it in the app's localStorage.
const storeAttempts = (failedCount: number, lockedUntilMs: number | null) =>
  localStorage.setItem(
    PASSWORD_ATTEMPTS_STORAGE_KEY,
    JSON.stringify({ failedCount, lockedUntilMs })
  );

const renderSettings = async () => {
  const clock = createManualClock(START);
  render(<SecuritySettings clock={clock} />, { store });
  // The first reading of the count settles after the first render.
  await waitFor(() => expect(screen.getByTestId("password-attempts")).not.toBeEmptyDOMElement());
  return clock;
};

const advance = async (clock: ReturnType<typeof createManualClock>, ms: number) => {
  await act(async () => {
    clock.advance(ms);
    await Promise.resolve();
  });
};

const section = (name: string) => screen.getByRole("region", { name });
const statement = (title: string) => screen.getByText(title).parentElement!;

describe("<SecuritySettings />", () => {
  it("says how this computer keeps the wallet, with the numbers the code uses", async () => {
    await renderSettings();

    expect(section("How your wallet is stored on this computer")).toBeVisible();
    expect(statement("The rest of your wallet is encrypted too")).toHaveTextContent(
      "That key is stored locked with your password, so they can be read only after you unlock Maroni."
    );
    expect(statement("A few things stay readable")).toHaveTextContent(
      "the fingerprints of your seed phrases and the addresses of your secret key accounts"
    );
    expect(statement("A few things stay readable")).toHaveTextContent(
      "So do the time Maroni was last used and a random ID of its current session, which the lock after 15 minutes without use reads."
    );
    expect(statement("A few things stay readable")).not.toHaveTextContent(/how long|waits before/);
    expect(statement("Balances and history are cached encrypted")).toHaveTextContent(
      "encrypted with the same key"
    );
    expect(
      statement("A wallet from an earlier version is encrypted at the first unlock")
    ).toHaveTextContent("settings an earlier version saved without any account");
    expect(screen.queryByText("Everything else is stored unencrypted")).not.toBeInTheDocument();
    expect(
      statement("Seed phrases and secret keys are encrypted with your password")
    ).toHaveTextContent(
      `${PASSWORD_KEY_DERIVATION.iterations.toLocaleString("en-US")} rounds of hashing`
    );
    expect(statement("Every wallet has a password")).toHaveTextContent(
      "also one with only Ledger or social accounts"
    );
    expect(statement("The key to the rest of your wallet changes with it")).toBeVisible();

    // It opens locked, and locks on demand, after a fixed time without use and at sleep.
    expect(statement("Maroni opens locked")).toHaveTextContent(
      "Each time you start Maroni or open its window again, it asks for your password before it shows your wallet."
    );
    expect(statement("Maroni locks after 15 minutes without use")).toHaveTextContent(
      "Clicking, typing or scrolling in Maroni's window counts as use. A dApp request, a window left open or moving the pointer doesn't. A minimised or hidden window keeps counting and locks after 15 minutes too."
    );
    expect(statement("Sleep locks it too")).toHaveTextContent(
      "Maroni locks when your computer goes to sleep, and on macOS and Windows when you lock your computer."
    );
    expect(statement("Lock Maroni locks it now")).toHaveTextContent(
      "closes without signing anything. Your batches stay."
    );
    expect(statement("Locking keeps the encrypted cache")).toBeVisible();
    expect(statement("The key stays in memory only")).toHaveTextContent(
      "Maroni never writes it to disk"
    );
    expect(screen.queryByText("Maroni on this computer never locks")).not.toBeInTheDocument();
    // No period to choose, and no tabs.
    expect(screen.queryByText(/choose from|Lock after/)).not.toBeInTheDocument();
    expect(screen.queryByText(/locks every tab/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\btab\b/)).not.toBeInTheDocument();

    for (const { afterFailures, waitMs } of ATTEMPT_WAITS) {
      expect(statement("Wrong passwords make Maroni wait")).toHaveTextContent(
        new RegExp(`the ${afterFailures}(st|nd|rd|th)\\b[^.]*?${waitMs / MINUTE} minutes?`)
      );
    }
    expect(statement("The wait covers every password prompt")).toHaveTextContent(
      "kept in Maroni's data folder"
    );
    // The file is encrypted as a whole; files saved before that are not.
    expect(statement("The whole file is encrypted with that password")).toHaveTextContent(
      "The account names, addresses, contacts, networks and everything else in it are encrypted"
    );
    expect(statement("Restoring it asks for that password")).toHaveTextContent(
      "Restore from Backup asks for the password the file was saved with. Maroni then opens the restored wallet with it."
    );
    expect(
      statement("Backup files from earlier versions are not encrypted as a whole")
    ).toHaveTextContent(
      "They restore after you enter the password the wallet had, or choose one if it had none."
    );
    expect(statement("Backup file passwords are not counted")).toHaveTextContent(
      "A wrong password for a backup file you restore starts no wait."
    );
    expect(screen.queryByText("Only the secrets in it are encrypted")).not.toBeInTheDocument();
    expect(screen.queryByText("Restoring it needs no password")).not.toBeInTheDocument();
  });

  describe("wrong passwords", () => {
    it("says when there are none", async () => {
      await renderSettings();

      expect(screen.getByTestId("password-attempts")).toHaveTextContent("No failed attempts");
    });

    it("says how many there are and what the next one starts", async () => {
      storeAttempts(4, null);
      await renderSettings();

      const status = screen.getByTestId("password-attempts");
      expect(status).toHaveTextContent("4 failed attempts in a row");
      expect(status).toHaveTextContent("The next wrong password starts a wait of 5 minutes.");
    });

    it("counts a running wait down by the clock and clears it when it ends", async () => {
      storeAttempts(5, START + 5 * MINUTE);
      const clock = await renderSettings();

      const status = screen.getByTestId("password-attempts");
      expect(within(status).getByRole("timer")).toHaveTextContent("5:00");

      await advance(clock, MINUTE + 1000);
      expect(within(status).getByRole("timer")).toHaveTextContent("3:59");

      await advance(clock, 4 * MINUTE);
      expect(within(status).queryByRole("timer")).not.toBeInTheDocument();
      expect(status).toHaveTextContent("5 failed attempts in a row");
    });
  });

  describe("actions", () => {
    it("opens the password change of the settings", async () => {
      const user = userEvent.setup();
      await renderSettings();

      await user.click(
        within(section("Your password")).getByRole("button", { name: "Change password" })
      );

      expect(dynamicModalContextMock.openWith).toHaveBeenCalledWith(<ChangePasswordForm />);
    });

    it("locks Maroni as the side menu does", async () => {
      const lock = vi.spyOn(vault, "lock").mockResolvedValue(undefined);
      const user = userEvent.setup();
      await renderSettings();

      const button = within(section("When the wallet locks")).getByRole("button", {
        name: "Lock Maroni",
      });
      await user.click(button);

      expect(lock.mock.calls).toEqual([["manual"]]);
      lock.mockRestore();
    });

    it("disables Lock Maroni while the lock is under way", async () => {
      const isLocking = vi.spyOn(vault, "isLocking").mockReturnValue(true);
      await renderSettings();

      expect(
        within(section("When the wallet locks")).getByRole("button", { name: "Lock Maroni" })
      ).toBeDisabled();
      isLocking.mockRestore();
    });

    it("opens the password check of the backup download", async () => {
      const user = userEvent.setup();
      await renderSettings();

      await user.click(
        within(section("Backups")).getByRole("button", { name: "Download backup file" })
      );

      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText("Maroni Master Password")).toBeVisible();
      expect(within(dialog).getByTestId("password")).toBeVisible();
    });
  });
});

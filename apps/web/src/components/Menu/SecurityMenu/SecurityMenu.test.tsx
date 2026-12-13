import {
  ATTEMPT_WAITS,
  PASSWORD_ATTEMPTS_STORAGE_KEY,
  PASSWORD_KEY_DERIVATION,
} from "@maroni/crypto";
import { mockImplicitAccount } from "@maroni/core";
import {
  IDLE_LOCK_MS,
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeStore,
  useDownloadBackupFile,
} from "@maroni/state";
import { createManualClock } from "@maroni/test-utils";

import { SecurityMenu } from "./SecurityMenu";
import {
  act,
  dynamicDrawerContextMock,
  renderInDrawer,
  screen,
  userEvent,
  waitFor,
  within,
} from "../../../testUtils";
import { lockWallet } from "../../../utils/lockWallet";
import { ChangePasswordMenu } from "../ChangePasswordMenu/ChangePasswordMenu";

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useDownloadBackupFile: vi.fn(),
}));

vi.mock("../../../utils/lockWallet", () => ({ lockWallet: vi.fn() }));

const START = Date.parse("2026-01-01T10:00:00.000Z");
const MINUTE = 60_000;

let store: MaroniStore;
const account = mockImplicitAccount(0);

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
});

// The count of wrong passwords, as the attempt limiter stores it in this browser.
const storeAttempts = (failedCount: number, lockedUntilMs: number | null) =>
  localStorage.setItem(
    PASSWORD_ATTEMPTS_STORAGE_KEY,
    JSON.stringify({ failedCount, lockedUntilMs })
  );

const renderMenu = async () => {
  const clock = createManualClock(START);
  await renderInDrawer(<SecurityMenu clock={clock} />, store);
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

describe("<SecurityMenu />", () => {
  it("says how this browser keeps the wallet, with the numbers the code uses", async () => {
    await renderMenu();

    expect(screen.getByRole("heading", { name: "Security" })).toBeVisible();
    expect(section("How your wallet is stored in this browser")).toBeVisible();
    expect(statement("The rest of your wallet is encrypted too")).toHaveTextContent(
      "encrypted with a random key"
    );
    expect(
      statement("Seed phrases and secret keys are encrypted with your password")
    ).toHaveTextContent(
      `${PASSWORD_KEY_DERIVATION.iterations.toLocaleString("en-US")} rounds of hashing`
    );
    expect(
      statement("Seed phrases and secret keys are encrypted with your password")
    ).toHaveTextContent(`${PASSWORD_KEY_DERIVATION.keyBits}-bit key`);

    // The idle lock of every tab, which the desktop app does not have.
    const idleMinutes = IDLE_LOCK_MS / MINUTE;
    expect(statement(`Maroni locks after ${idleMinutes} minutes without use`)).toHaveTextContent(
      `Clicking, tapping, typing or scrolling in any unlocked Maroni tab counts as use and keeps all of them open. A dApp request, a page left open or moving the pointer doesn't. After ${idleMinutes} minutes without use, every tab goes back to the lock screen, also tabs in the background.`
    );
    expect(statement("Closing the tab ends its session")).toHaveTextContent(
      `A browser that reopens closed tabs can bring a session back if Maroni was used in the last ${idleMinutes} minutes.`
    );
    expect(statement("A few things stay readable")).toHaveTextContent(
      "and so do the count of wrong passwords and the time Maroni was last used."
    );
    expect(statement("Lock Maroni locks every tab now")).toHaveTextContent(
      "It also deletes the cached balances and history. Every tab opens at the lock screen."
    );
    expect(screen.queryByText(/after you unlock it/)).not.toBeInTheDocument();
    expect(screen.queryByText(/never locks/)).not.toBeInTheDocument();
    expect(screen.queryByText(/data folder/)).not.toBeInTheDocument();

    for (const { afterFailures, waitMs } of ATTEMPT_WAITS) {
      expect(statement("Wrong passwords make Maroni wait")).toHaveTextContent(
        new RegExp(`the ${afterFailures}(st|nd|rd|th)\\b[^.]*?${waitMs / MINUTE} minutes?`)
      );
    }
    expect(statement("The wait covers every password prompt")).toHaveTextContent(
      "kept in this browser's storage"
    );
    expect(statement("This only slows guessing inside Maroni")).toHaveTextContent(
      "try passwords against the copy directly"
    );
    expect(screen.getByText("Backup file passwords are not counted")).toBeVisible();
  });

  describe("wrong passwords", () => {
    it("says when there are none", async () => {
      await renderMenu();

      expect(screen.getByTestId("password-attempts")).toHaveTextContent("No failed attempts");
    });

    it("says how many there are and how many more start a wait", async () => {
      storeAttempts(1, null);
      await renderMenu();

      const status = screen.getByTestId("password-attempts");
      expect(status).toHaveTextContent("1 failed attempt");
      expect(status).toHaveTextContent("2 more wrong passwords start a wait of 1 minute.");
    });

    it("counts a running wait down by the clock and clears it when it ends", async () => {
      storeAttempts(3, START + MINUTE);
      const clock = await renderMenu();

      const status = screen.getByTestId("password-attempts");
      expect(status).toHaveTextContent("3 failed attempts in a row");
      expect(within(status).getByRole("timer")).toHaveTextContent("1:00");

      await advance(clock, 15_000);
      expect(within(status).getByRole("timer")).toHaveTextContent("0:45");

      await advance(clock, 45_000);
      expect(within(status).queryByRole("timer")).not.toBeInTheDocument();
      expect(status).toHaveTextContent("The next wrong password starts a wait of 1 minute.");
    });

    it("shows a wrong password typed while it is open", async () => {
      const clock = await renderMenu();

      storeAttempts(2, null);
      await advance(clock, 1000);

      expect(screen.getByTestId("password-attempts")).toHaveTextContent(
        "2 failed attempts in a row"
      );
    });
  });

  describe("actions", () => {
    it("opens the password change of the menu", async () => {
      const user = userEvent.setup();
      await renderMenu();

      await user.click(
        within(section("Your password")).getByRole("button", { name: "Change password" })
      );

      expect(dynamicDrawerContextMock.openWith).toHaveBeenCalledWith(<ChangePasswordMenu />);
    });

    it("locks the tab once, however often Lock Maroni is pressed", async () => {
      const user = userEvent.setup();
      await renderMenu();
      const lock = within(section("When the wallet locks")).getByRole("button", {
        name: "Lock Maroni",
      });

      await user.click(lock);
      await user.click(lock);

      expect(lockWallet).toHaveBeenCalledTimes(1);
      expect(lock).toBeDisabled();
    });

    it("downloads the backup file the menu downloads", async () => {
      const user = userEvent.setup();
      const download = vi.fn();
      vi.mocked(useDownloadBackupFile).mockReturnValue(download);
      await renderMenu();

      await user.click(within(section("Backups")).getByRole("button", { name: "Save backup" }));

      expect(download).toHaveBeenCalledTimes(1);
    });

    it("leaves out locking and the backup where the menu leaves them out", async () => {
      store.dispatch(
        accountsActions.setIsVerified({ pkh: account.address.pkh, isVerified: false })
      );
      await renderMenu();

      expect(screen.queryByRole("button", { name: "Lock Maroni" })).not.toBeInTheDocument();
      expect(screen.queryByText("Lock Maroni locks every tab now")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Save backup" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Change password" })).toBeVisible();
    });
  });
});

import { mockLedgerAccount } from "@maroni/core";
import {
  IDLE_LOCK_MS,
  accountsActions,
  createMemoryQueryStorage,
  makeQueryClient,
  makeStore,
} from "@maroni/state";
import { useEffect } from "react";

import { INCOMPLETE_TITLE } from "./IncompleteWipe";
import { useOffboardingModal } from "./useOffboardingModal";
import { act, render, screen, userEvent, waitFor } from "../../mocks/testUtils";
import { type LockRequests, watchLockTriggers } from "../../vault/lockTriggers";
import { type Vault, type VaultStorage, createVault } from "../../vault/vault";

// The app's vault, here a real one over storage of the test's own, with the idle lock and the
// computer's lock requests watching it as in the app.
const app = vi.hoisted(() => ({ vault: null as Vault | null }));
vi.mock("../../vault/appVault", () => ({
  vault: new Proxy(
    {},
    {
      get: (_target, property) => {
        if (app.vault === null) {
          throw new Error("No vault for this test");
        }
        return Reflect.get(app.vault, property);
      },
    }
  ),
}));

// A new wallet's password derives a key in 600k PBKDF2 iterations.
vi.setConfig({ testTimeout: 60_000 });

type WipeAnswer = { status: "wiped" } | { status: "incomplete" };

const storageOf = (entries: Map<string, string>): VaultStorage => ({
  getItem: key => entries.get(key) ?? null,
  setItem: (key, value) => {
    entries.set(key, value);
  },
  removeItem: key => {
    entries.delete(key);
  },
});

const originalLocation = window.location;
const replace = vi.fn();
const reload = vi.fn();
let requestLock: () => void = () => {};
let stopTriggers: () => void = () => {};

// The main process's answers to the wipes, each held until the test gives it.
let answers: ((answer: WipeAnswer) => void)[] = [];
const wipeLocalData = vi.fn(
  () =>
    new Promise<WipeAnswer>(resolve => {
      answers.push(resolve);
    })
);

beforeEach(async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  answers = [];
  wipeLocalData.mockClear();
  replace.mockClear();
  reload.mockClear();
  const lockRequests: LockRequests = {
    onLockRequested: callback => {
      requestLock = callback;
    },
  };
  vi.stubGlobal("electronAPI", { wipeLocalData });
  const { href, origin, pathname, search, hash } = originalLocation;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { href, origin, pathname, search, hash, replace },
  });

  // An open wallet, whose idle lock watches.
  const store = makeStore();
  const vault = createVault({
    store,
    queryClient: makeQueryClient(),
    storage: storageOf(new Map()),
    session: storageOf(new Map()),
    queryStorage: createMemoryQueryStorage,
    reload,
    report: vi.fn(),
  });
  app.vault = vault;
  stopTriggers = watchLockTriggers(vault, { lockRequests, report: vi.fn() });
  await vault.create("Wallet password 42!");
  store.dispatch(accountsActions.addAccount(mockLedgerAccount(1)));
  await vi.waitFor(() => {
    if (vault.getState().status !== "open") {
      throw new Error("The wallet is not open yet.");
    }
  });
});

afterEach(() => {
  stopTriggers();
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// The dialog as the settings open it.
const SettingsWithDialog = () => {
  const { modalElement, onOpen } = useOffboardingModal();
  useEffect(() => {
    onOpen();
  }, [onOpen]);
  return modalElement;
};

const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

const submitOffboarding = async () => {
  const person = user();
  render(<SettingsWithDialog />);
  await act(() => person.click(screen.getByRole("checkbox")));
  await act(() => person.type(screen.getByPlaceholderText("Enter code word to confirm"), "wasabi"));
  await act(() => person.click(screen.getByRole("button", { name: "Confirm" })));
  await waitFor(() => expect(wipeLocalData).toHaveBeenCalled());
  return person;
};

/**
 * Sends the events the idle lock listens to, lets the period pass, and asks to lock as the
 * computer does; says which events reached the page.
 */
const tryToLock = () => {
  const reached: string[] = [];
  const target = document.body;
  const types = ["pointerdown", "pointermove", "keydown", "click", "input", "wheel"];
  for (const type of types) {
    target.addEventListener(type, () => reached.push(type), { once: true });
  }
  for (const type of types) {
    target.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
  }
  window.dispatchEvent(new Event("focus"));
  document.dispatchEvent(new Event("visibilitychange"));
  act(() => {
    vi.advanceTimersByTime(IDLE_LOCK_MS + 60_000);
  });
  requestLock();
  return reached;
};

describe("off-boarding with the idle lock and the computer's lock requests watching", () => {
  it("locks nothing and holds back no event while the main process wipes", async () => {
    await submitOffboarding();
    // Logout has cleared the page's storage; the idle lock keeps its records in memory.
    expect(localStorage.length).toBe(0);

    expect(tryToLock()).toEqual([
      "pointerdown",
      "pointermove",
      "keydown",
      "click",
      "input",
      "wheel",
    ]);
    await act(async () => Promise.resolve());

    expect(reload).not.toHaveBeenCalled();
    expect(app.vault?.isLocking()).toBe(false);
    answers[0]?.({ status: "wiped" });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(reload).not.toHaveBeenCalled();
  });

  it("keeps the incomplete-wipe dialog usable: Try again runs, and nothing locks", async () => {
    const person = await submitOffboarding();
    answers[0]?.({ status: "incomplete" });
    const tryAgain = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByRole("heading", { name: INCOMPLETE_TITLE })).toBeVisible();

    tryToLock();
    await act(() => person.hover(tryAgain));
    await act(() => person.click(tryAgain));

    await waitFor(() => expect(wipeLocalData).toHaveBeenCalledTimes(2));
    expect(reload).not.toHaveBeenCalled();
    answers[1]?.({ status: "wiped" });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(reload).not.toHaveBeenCalled();
  });
});

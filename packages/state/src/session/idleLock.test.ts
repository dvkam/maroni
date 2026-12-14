import { createRequire } from "node:module";

import { dispatchTrustedEvent } from "@maroni/test-utils/trustedEvent";

import type * as IdleLockModule from "./idleLock";
import {
  IDLE_LOCK_MS,
  LAST_USE_KEY,
  SESSION_GENERATION_KEY,
  type SessionEnd,
  TAB_SESSION_KEY,
} from "./idleLock";
import { NONCE_NAME } from "../utils/localEncryptionKey";

type IdleLock = typeof IdleLockModule;
type Jsdom = {
  JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis };
};

const isJsdom = (value: unknown): value is Jsdom =>
  typeof value === "object" && value !== null && typeof Reflect.get(value, "JSDOM") === "function";

// Each tab is a window of its own, with its own sessionStorage, document and listeners, and a
// module instance of its own, as after a page load. They share one localStorage, which tells the
// other tabs of a change, never the tab that made it, and one clock.
const jsdom: unknown = createRequire(import.meta.url)("jsdom");
if (!isJsdom(jsdom)) {
  throw new Error("jsdom no longer exports JSDOM.");
}
const { JSDOM } = jsdom;
const PAGE = '<!doctype html><body><button type="button">Send</button><input name="memo"></body>';
const ORIGIN = "https://maroni.test/";

const START = Date.parse("2026-12-13T10:00:00Z");
const MINUTE = 60_000;
const SECOND = 1000;

type Tab = {
  readonly name: string;
  readonly window: Window & typeof globalThis;
  readonly idle: IdleLock;
  /** What `onEnd` was called with. */
  readonly ended: SessionEnd[];
  /** Events of the page that reached its own listeners, after the idle lock's. */
  readonly reached: string[];
  /** A frozen tab, or one in the back/forward cache, hears nothing of the others. */
  frozen: boolean;
  stop: (() => void) | null;
};

const createBrowser = () => {
  const values = new Map<string, string>();
  const tabs: Tab[] = [];
  const browser = { values, tabs, refusesWrites: false };

  // Synchronously, within the write, where a browser queues the `storage` event for later. The
  // idle lock reads storage when it handles the event, so the order is the same either way.
  const tell = (
    from: Tab,
    key: string | null,
    oldValue: string | null,
    newValue: string | null
  ) => {
    for (const tab of tabs) {
      if (tab !== from && !tab.frozen) {
        tab.window.dispatchEvent(
          new tab.window.StorageEvent("storage", { key, oldValue, newValue, url: ORIGIN })
        );
      }
    }
  };

  const storageOf = (tab: Tab): Storage => ({
    get length() {
      return values.size;
    },
    key: index => [...values.keys()][index] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      if (browser.refusesWrites) {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      }
      const oldValue = values.get(key) ?? null;
      values.set(key, value);
      tell(tab, key, oldValue, value);
    },
    removeItem: key => {
      const oldValue = values.get(key) ?? null;
      if (oldValue !== null) {
        values.delete(key);
        tell(tab, key, oldValue, null);
      }
    },
    clear: () => {
      values.clear();
      tell(tab, null, null, null);
    },
  });

  /** A tab loading the app: a new window, and the module loaded afresh. */
  const openTab = async (name: string): Promise<Tab> => {
    vi.resetModules();
    const idle = await import("./idleLock");
    const { window } = new JSDOM(PAGE, { url: ORIGIN });
    const tab: Tab = { name, window, idle, ended: [], reached: [], frozen: false, stop: null };
    Object.defineProperty(window, "localStorage", { value: storageOf(tab), configurable: true });
    for (const type of ["pointerdown", "keydown", "click", "input", "wheel", "pointermove"]) {
      window.document.addEventListener(type, () => {
        tab.reached.push(type);
      });
    }
    tabs.push(tab);
    return tab;
  };

  return { ...browser, browser, openTab };
};

let browser: ReturnType<typeof createBrowser>;

// The module reads `window` when it is called; the call runs as the tab's own script.
const inTab = <T>(tab: Tab, run: () => T): T => {
  const page = globalThis.window;
  vi.stubGlobal("window", tab.window);
  try {
    return run();
  } finally {
    vi.stubGlobal("window", page);
  }
};

// As the web app does when a session ends: the tab's key and session go first.
const watch = (tab: Tab) =>
  inTab(tab, () => {
    tab.stop = tab.idle.watchIdleLock({
      onEnd: why => {
        tab.ended.push(why);
        tab.window.sessionStorage.clear();
      },
    });
    return tab.stop;
  });

/** The password or a passkey unlocks this tab. */
const unlock = (tab: Tab) =>
  inTab(tab, () => {
    tab.window.sessionStorage.setItem(NONCE_NAME, "the tab's key");
    tab.idle.startSession();
    return watch(tab);
  });

/** Lock Maroni in this tab, as the web app does it. */
const lockMaroni = (tab: Tab) =>
  inTab(tab, () => {
    tab.idle.endSessionInEveryTab();
    tab.window.sessionStorage.clear();
  });

/** A reload: the same window and sessionStorage, the module loaded afresh. */
const reload = async (tab: Tab): Promise<Tab> => {
  tab.stop?.();
  vi.resetModules();
  const reloaded: Tab = { ...tab, idle: await import("./idleLock"), ended: [], stop: null };
  browser.tabs[browser.tabs.indexOf(tab)] = reloaded;
  return reloaded;
};

const button = (tab: Tab) => tab.window.document.querySelector("button")!;
const field = (tab: Tab) => tab.window.document.querySelector("input")!;

/**
 * A person's click, tap, key press or text, as the browser reports it. Returns `!prevented`. As
 * in a browser, `input` cannot be cancelled.
 */
const personUses = (tab: Tab, type = "pointerdown") =>
  dispatchTrustedEvent(type === "input" ? field(tab) : button(tab), type, {
    bubbles: true,
    cancelable: type !== "input",
  });

/** The same event made by a script: `window.maroniApi`, a dApp page, an extension. */
const scriptUses = (tab: Tab, type: string) =>
  button(tab).dispatchEvent(new tab.window.Event(type, { bubbles: true, cancelable: true }));

const pageEvent = (tab: Tab, type: "pageshow" | "focus" | "pagehide") => {
  tab.window.dispatchEvent(new tab.window.Event(type));
};

const setVisibility = (tab: Tab, state: "visible" | "hidden") => {
  Object.defineProperty(tab.window.document, "visibilityState", {
    value: state,
    configurable: true,
  });
  tab.window.document.dispatchEvent(new tab.window.Event("visibilitychange"));
};

const resume = (tab: Tab) => {
  tab.frozen = false;
  tab.window.document.dispatchEvent(new tab.window.Event("resume"));
};

const lastUse = () => browser.values.get(LAST_USE_KEY);
const at = (minutes: number) => String(START + minutes * MINUTE);

const advance = (ms: number) => {
  vi.advanceTimersByTime(ms);
};

/**
 * The idle lock's timers. jsdom's own, which its storage sets for every change (one millisecond
 * ahead when set from a timer), run first.
 */
const idleTimers = () => {
  vi.advanceTimersByTime(1);
  return vi.getTimerCount();
};

/** Moves the clock without running timers, as sleep does. */
const sleep = (ms: number) => {
  vi.setSystemTime(Date.now() + ms);
};

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  browser = createBrowser();
});

afterEach(() => {
  for (const tab of browser.tabs) {
    tab.stop?.();
    tab.window.close();
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a session", () => {
  it("ends 15 minutes after the last use, and use extends it", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);
    expect(IDLE_LOCK_MS).toBe(15 * MINUTE);

    advance(10 * MINUTE);
    personUses(tab);
    advance(5 * MINUTE);
    expect(tab.ended).toEqual([]);

    advance(10 * MINUTE - 1);
    expect(tab.ended).toEqual([]);
    advance(1);
    expect(tab.ended).toEqual(["idle"]);
  });

  it.each(["pointerdown", "keydown", "wheel", "click", "input"])(
    "counts a person's %s as use",
    async type => {
      const tab = await browser.openTab("A");
      unlock(tab);

      advance(10 * MINUTE);
      personUses(tab, type);
      advance(10 * MINUTE);

      expect(tab.ended).toEqual([]);
      expect(lastUse()).toBe(at(10));
    }
  );

  it.each(["pointerdown", "keydown", "click", "input", "wheel"])(
    "does not count a script's %s",
    async type => {
      const tab = await browser.openTab("A");
      unlock(tab);

      advance(10 * MINUTE);
      scriptUses(tab, type);
      advance(5 * MINUTE);

      expect(tab.ended).toEqual(["idle"]);
      expect(lastUse()).toBe(at(0));
    }
  );

  it("does not count pointer movement, focus or the tab coming back into view", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);

    advance(10 * MINUTE);
    dispatchTrustedEvent(button(tab), "pointermove");
    pageEvent(tab, "focus");
    pageEvent(tab, "pageshow");
    setVisibility(tab, "visible");
    resume(tab);
    advance(5 * MINUTE);

    expect(tab.ended).toEqual(["idle"]);
    expect(lastUse()).toBe(at(0));
  });

  it.each([
    [
      "pointer movement",
      (tab: Tab) => {
        dispatchTrustedEvent(button(tab), "pointermove");
      },
    ],
    ["focus", (tab: Tab) => pageEvent(tab, "focus")],
    ["pageshow", (tab: Tab) => pageEvent(tab, "pageshow")],
    ["becoming visible", (tab: Tab) => setVisibility(tab, "visible")],
    ["resume", (tab: Tab) => resume(tab)],
  ])("ends a session that is over on %s", async (_, check) => {
    const tab = await browser.openTab("A");
    unlock(tab);

    sleep(16 * MINUTE);
    check(tab);

    expect(tab.ended).toEqual(["idle"]);
  });

  it("runs one timer while idle, and one more for a pending write while in use", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);
    expect(idleTimers()).toBe(1);

    personUses(tab);
    advance(SECOND);
    personUses(tab);
    personUses(tab, "keydown");
    expect(idleTimers()).toBe(2);

    advance(30 * SECOND);
    expect(idleTimers()).toBe(1);

    tab.stop?.();
    expect(idleTimers()).toBe(0);
  });

  it("calls onEnd once and then listens to nothing", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);

    advance(15 * MINUTE);
    expect(tab.ended).toEqual(["idle"]);
    expect(idleTimers()).toBe(0);

    personUses(tab);
    pageEvent(tab, "pageshow");
    advance(60 * MINUTE);
    expect(tab.ended).toEqual(["idle"]);
    expect(tab.reached).toEqual(["pointerdown"]);
  });

  it("returns the same stop function to a second call and adds nothing", async () => {
    const tab = await browser.openTab("A");
    const stop = unlock(tab);

    expect(watch(tab)).toBe(stop);
    expect(idleTimers()).toBe(1);

    advance(15 * MINUTE);
    expect(tab.ended).toEqual(["idle"]);
  });
});

describe("the shared last use", () => {
  it("is written at once on the first use, then at most every 30 seconds, with a trailing write", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);
    advance(MINUTE);

    personUses(tab);
    expect(lastUse()).toBe(at(1));

    advance(10 * SECOND);
    personUses(tab);
    advance(10 * SECOND);
    personUses(tab, "keydown");
    expect(lastUse()).toBe(at(1));

    advance(10 * SECOND - 1);
    expect(lastUse()).toBe(at(1));
    advance(1);
    expect(lastUse()).toBe(String(START + MINUTE + 20 * SECOND));
  });

  it.each([
    ["the page is left", (tab: Tab) => pageEvent(tab, "pagehide")],
    ["the tab is hidden", (tab: Tab) => setVisibility(tab, "hidden")],
  ])("writes a pending use at once when %s", async (_, leave) => {
    const tab = await browser.openTab("A");
    unlock(tab);
    advance(MINUTE);
    personUses(tab);
    advance(5 * SECOND);
    personUses(tab);

    leave(tab);

    expect(lastUse()).toBe(String(START + MINUTE + 5 * SECOND));
    expect(idleTimers()).toBe(1);
  });

  it("is not written while idle", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);
    const writes = vi.spyOn(tab.window.localStorage, "setItem");

    advance(14 * MINUTE);
    pageEvent(tab, "pagehide");
    setVisibility(tab, "hidden");
    advance(MINUTE);

    expect(writes).not.toHaveBeenCalled();
    expect(tab.ended).toEqual(["idle"]);
  });

  it("is never moved back by a tab that knows of an older use", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);

    advance(MINUTE);
    personUses(a);
    advance(5 * SECOND);
    // Written by A with its next write, at 1:30.
    personUses(a);
    advance(15 * SECOND);
    personUses(b);
    expect(lastUse()).toBe(String(START + MINUTE + 20 * SECOND));

    advance(10 * SECOND);
    expect(lastUse()).toBe(String(START + MINUTE + 20 * SECOND));
  });

  it("is no write where the browser refuses it, and the tab still counts its own use", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);
    browser.browser.refusesWrites = true;

    advance(10 * MINUTE);
    expect(() => personUses(tab)).not.toThrow();
    expect(lastUse()).toBe(at(0));
    advance(15 * MINUTE - 1);
    expect(tab.ended).toEqual([]);
    advance(1);
    expect(tab.ended).toEqual(["idle"]);
  });

  it.each([
    ["garbage", "soon"],
    ["a negative number", "-1"],
    ["a time more than a period ahead", at(40)],
  ])("is ignored when it holds %s", async (_, value) => {
    const tab = await browser.openTab("A");
    unlock(tab);

    advance(10 * MINUTE);
    browser.values.set(LAST_USE_KEY, value);
    advance(5 * MINUTE);

    // Ended at this tab's own deadline, as if nothing had been written.
    expect(tab.ended).toEqual(["idle"]);
  });

  it("counts a time slightly ahead, as after the clock moved back, as now", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);

    advance(10 * MINUTE);
    browser.values.set(LAST_USE_KEY, String(Date.now() + 5 * MINUTE));
    advance(5 * MINUTE);
    expect(tab.ended).toEqual([]);
    advance(15 * MINUTE);
    expect(tab.ended).toEqual(["idle"]);
  });

  it("ends the session when it is missing at a check", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);

    browser.values.delete(LAST_USE_KEY);
    personUses(tab);

    expect(tab.ended).toEqual(["idle"]);
  });
});

describe("several tabs", () => {
  it("keeps every tab open while one is in use, and reads another tab's use at its deadline", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);
    const reads = vi.spyOn(b.window.localStorage, "getItem");

    advance(10 * MINUTE);
    personUses(a);
    // B does not react to the write; it reads at its own deadline.
    expect(reads).not.toHaveBeenCalled();

    advance(6 * MINUTE);
    expect(a.ended).toEqual([]);
    expect(b.ended).toEqual([]);

    advance(9 * MINUTE);
    expect(a.ended).toEqual(["idle"]);
    expect(b.ended).toEqual(["idle"]);
  });

  it("ends a hidden tab with the rest", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);
    setVisibility(b, "hidden");

    advance(15 * MINUTE);

    expect(a.ended).toEqual(["idle"]);
    expect(b.ended).toEqual(["idle"]);
  });

  it("lets a tab that unlocks while another is open join its session", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    const generation = browser.values.get(SESSION_GENERATION_KEY);

    advance(10 * MINUTE);
    unlock(b);

    expect(browser.values.get(SESSION_GENERATION_KEY)).toBe(generation);
    expect(b.window.sessionStorage.getItem(TAB_SESSION_KEY)).toBe(generation);
    // Unlocking counts as use in every tab.
    advance(10 * MINUTE);
    expect(a.ended).toEqual([]);
    advance(5 * MINUTE);
    expect(a.ended).toEqual(["idle"]);
  });

  it("starts a new session for an unlock after the period, as after a restored backup", async () => {
    const a = await browser.openTab("A");
    unlock(a);
    const old = browser.values.get(SESSION_GENERATION_KEY);
    // A late tab: its timer has not run yet.
    a.frozen = true;
    vi.setSystemTime(START + 20 * MINUTE);

    const b = await browser.openTab("B");
    unlock(b);

    expect(browser.values.get(SESSION_GENERATION_KEY)).not.toBe(old);
    expect(lastUse()).toBe(at(20));
    resume(a);
    // It was over before the other tab started anew.
    expect(a.ended).toEqual(["idle"]);
    expect(b.ended).toEqual([]);
  });

  it("ends the tab that finds the shared session removed, as by a reset in another tab", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);

    advance(MINUTE);
    inTab(a, () => {
      a.window.localStorage.removeItem(SESSION_GENERATION_KEY);
    });

    expect(b.ended).toEqual(["lockedElsewhere"]);
  });

  it("ends every tab when the storage is cleared, as by signing out in another tab", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);

    inTab(a, () => {
      a.window.localStorage.clear();
    });

    expect(b.ended).toEqual(["lockedElsewhere"]);
  });
});

describe("Lock Maroni", () => {
  it("ends every other tab with lockedElsewhere and this one without onEnd", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    const c = await browser.openTab("C");
    unlock(a);
    unlock(b);
    unlock(c);

    advance(MINUTE);
    lockMaroni(a);

    expect(a.ended).toEqual([]);
    expect(b.ended).toEqual(["lockedElsewhere"]);
    expect(c.ended).toEqual(["lockedElsewhere"]);
    expect(idleTimers()).toBe(0);
  });

  it("ends a frozen tab when it resumes, also after an unlock elsewhere", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);
    b.frozen = true;

    advance(MINUTE);
    lockMaroni(a);
    advance(MINUTE);
    unlock(a);
    personUses(a);
    expect(b.ended).toEqual([]);

    resume(b);

    expect(b.ended).toEqual(["lockedElsewhere"]);
    expect(a.ended).toEqual([]);
  });

  it("ends a frozen tab at its first click, which does nothing else", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);
    b.frozen = true;
    lockMaroni(a);
    unlock(a);
    b.frozen = false;

    expect(personUses(b, "click")).toBe(false);

    expect(b.ended).toEqual(["lockedElsewhere"]);
    expect(b.reached).toEqual([]);
  });

  it("ends a tab restored from the back/forward cache on pageshow", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);
    b.frozen = true;
    lockMaroni(a);
    unlock(a);
    b.frozen = false;

    pageEvent(b, "pageshow");

    expect(b.ended).toEqual(["lockedElsewhere"]);
  });

  it("leaves a tab that missed it locked at its next load", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);
    b.frozen = true;
    lockMaroni(a);
    unlock(a);

    const restored = await reload(b);
    restored.frozen = false;

    expect(watch(restored)).toBeNull();
    expect(restored.ended).toEqual([]);
  });

  it("ends the others also where the browser refuses the new session", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);
    browser.browser.refusesWrites = true;

    lockMaroni(a);

    expect(browser.values.has(SESSION_GENERATION_KEY)).toBe(false);
    expect(b.ended).toEqual(["lockedElsewhere"]);
  });
});

describe("the event that finds the session over", () => {
  it.each(["pointerdown", "keydown", "click", "input"])(
    "is a %s that is prevented and reaches nothing else",
    async type => {
      const tab = await browser.openTab("A");
      unlock(tab);
      const ended: unknown[] = [];
      // The session ends before the page's own listeners run.
      tab.window.document.addEventListener(
        type,
        () => {
          ended.push(tab.window.sessionStorage.getItem(NONCE_NAME));
        },
        { capture: true }
      );

      sleep(15 * MINUTE);
      const notPrevented = personUses(tab, type);

      expect(tab.ended).toEqual(["idle"]);
      expect(tab.reached).toEqual([]);
      expect(ended).toEqual([]);
      // `input` cannot be cancelled; it still reaches nothing.
      expect(notPrevented).toBe(type === "input");
    }
  );

  it("is also a script's event, which never extends a session", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);

    sleep(16 * MINUTE);
    expect(scriptUses(tab, "click")).toBe(false);

    expect(tab.ended).toEqual(["idle"]);
    expect(tab.reached).toEqual([]);
  });

  it("is read against the stored values at that moment", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);
    // B misses the event of the lock; a cached value would let its next key press through.
    b.frozen = true;
    lockMaroni(a);
    b.frozen = false;

    expect(personUses(b, "keydown")).toBe(false);
    expect(b.ended).toEqual(["lockedElsewhere"]);
  });

  it("ends the session instead of extending it after sleep", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);

    sleep(30 * MINUTE);
    personUses(tab, "keydown");

    expect(tab.ended).toEqual(["idle"]);
    expect(lastUse()).toBe(at(0));
  });
});

describe("a reload", () => {
  it("goes on with the session within the period", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);
    advance(10 * MINUTE);
    personUses(tab);

    const reloaded = await reload(tab);
    advance(MINUTE);
    expect(watch(reloaded)).not.toBeNull();

    advance(13 * MINUTE);
    expect(reloaded.ended).toEqual([]);
    advance(MINUTE);
    expect(reloaded.ended).toEqual(["idle"]);
  });

  it.each([
    ["after the period", () => vi.setSystemTime(START + 15 * MINUTE)],
    ["without a stored last use", () => browser.values.delete(LAST_USE_KEY)],
    ["with garbage as the last use", () => browser.values.set(LAST_USE_KEY, "later")],
    ["without a stored session", () => browser.values.delete(SESSION_GENERATION_KEY)],
    ["under another session", () => browser.values.set(SESSION_GENERATION_KEY, "another")],
  ])("finds the session over %s, and calls nothing", async (_, change) => {
    const tab = await browser.openTab("A");
    unlock(tab);
    tab.stop?.();
    change();

    const reloaded = await reload(tab);

    expect(watch(reloaded)).toBeNull();
    expect(reloaded.ended).toEqual([]);
    expect(idleTimers()).toBe(0);
  });

  it("finds a tab unlocked before this change locked, as it has no session", async () => {
    const tab = await browser.openTab("A");
    tab.window.sessionStorage.setItem(NONCE_NAME, "the tab's key");

    expect(watch(tab)).toBeNull();
  });
});

// Two unlocked tabs; B has a use not yet written when its session then ends some way.
const tabsWithPendingUse = async () => {
  const a = await browser.openTab("A");
  const b = await browser.openTab("B");
  unlock(a);
  unlock(b);
  advance(MINUTE);
  personUses(b);
  advance(SECOND);
  personUses(b);
  return { a, b };
};

/**
 * What `tab` writes from here on: its pending write comes due, it is left and hidden, a person
 * uses it, and 20 minutes pass.
 */
const writesAfter = (tab: Tab) => {
  const writes = vi.spyOn(tab.window.localStorage, "setItem");
  advance(MINUTE);
  pageEvent(tab, "pagehide");
  setVisibility(tab, "hidden");
  personUses(tab);
  advance(20 * MINUTE);
  return writes.mock.calls;
};

describe("no write once this tab's session is over", () => {
  it("after signing out in this tab", async () => {
    const { b } = await tabsWithPendingUse();
    // The sign-out clears sessionStorage, then localStorage, without stopping the watcher.
    inTab(b, () => {
      b.window.sessionStorage.clear();
      b.window.localStorage.clear();
    });

    expect(writesAfter(b)).toEqual([]);
    expect(browser.values.size).toBe(0);
  });

  it("after Lock Maroni in this tab", async () => {
    const { b } = await tabsWithPendingUse();
    lockMaroni(b);
    const before = lastUse();

    expect(writesAfter(b)).toEqual([]);
    expect(lastUse()).toBe(before);
  });

  it("after a password change locks this tab", async () => {
    const { b } = await tabsWithPendingUse();
    // The lock clears the tab's sessionStorage before anything else.
    b.window.sessionStorage.clear();
    const before = lastUse();

    expect(writesAfter(b)).toEqual([]);
    expect(lastUse()).toBe(before);
  });

  it("after a reset in another tab", async () => {
    const { a, b } = await tabsWithPendingUse();
    inTab(a, () => {
      a.window.localStorage.removeItem(SESSION_GENERATION_KEY);
      a.window.localStorage.removeItem(LAST_USE_KEY);
    });

    expect(b.ended).toEqual(["lockedElsewhere"]);
    expect(writesAfter(b)).toEqual([]);
    expect(browser.values.size).toBe(0);
  });

  it("after the idle end", async () => {
    const { b } = await tabsWithPendingUse();
    sleep(20 * MINUTE);
    pageEvent(b, "focus");
    expect(b.ended).toEqual(["idle"]);
    const before = lastUse();

    expect(writesAfter(b)).toEqual([]);
    expect(lastUse()).toBe(before);
  });

  it("ends the session when its pending write finds it over, as after sleep", async () => {
    const tab = await browser.openTab("A");
    unlock(tab);
    advance(MINUTE);
    personUses(tab);
    advance(5 * SECOND);
    personUses(tab);
    const before = lastUse();

    // Asleep for 20 minutes; on waking, the pending write is the first thing to run.
    sleep(20 * MINUTE);
    advance(25 * SECOND);

    expect(tab.ended).toEqual(["idle"]);
    expect(lastUse()).toBe(before);
  });
});

describe("the reason a tab under an old session gives", () => {
  it("reads the last use of the other tabs before it says idle", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    unlock(b);
    // B hears nothing and runs nothing: a hidden, frozen tab.
    b.frozen = true;
    advance(10 * MINUTE);
    personUses(a);
    sleep(6 * MINUTE);
    lockMaroni(a);

    resume(b);

    // A was in use 6 minutes ago, so B did not lock for want of use.
    expect(b.ended).toEqual(["lockedElsewhere"]);
  });

  it("says idle under a session that another tab started after this one was over", async () => {
    const a = await browser.openTab("A");
    const b = await browser.openTab("B");
    unlock(a);
    a.frozen = true;
    sleep(20 * MINUTE);
    unlock(b);

    resume(a);

    expect(a.ended).toEqual(["idle"]);
  });

  it("marks the session Lock Maroni leaves as locked", async () => {
    const a = await browser.openTab("A");
    unlock(a);

    lockMaroni(a);

    expect(browser.values.get(SESSION_GENERATION_KEY)).toMatch(/^locked-[0-9a-f]{32}$/);
  });
});

describe("a clock moved back by more than the period", () => {
  it("keeps a tab in use open, and lets an unlock elsewhere join it", async () => {
    const a = await browser.openTab("A");
    unlock(a);
    advance(MINUTE);
    personUses(a);
    const generation = browser.values.get(SESSION_GENERATION_KEY);

    // The stored last use is now two hours ahead, which nobody can use.
    vi.setSystemTime(Date.now() - 2 * 60 * MINUTE);
    for (let minute = 0; minute < 30; minute += 5) {
      personUses(a, "keydown");
      advance(5 * MINUTE);
    }
    expect(a.ended).toEqual([]);
    expect(lastUse()).toBe(String(Date.now() - 5 * MINUTE));

    const b = await browser.openTab("B");
    unlock(b);

    expect(browser.values.get(SESSION_GENERATION_KEY)).toBe(generation);
    expect(b.window.sessionStorage.getItem(TAB_SESSION_KEY)).toBe(generation);
    expect(a.ended).toEqual([]);
  });
});

describe("the options of another app", () => {
  it("uses supplied session records without accessing browser storage", async () => {
    const tab = await browser.openTab("A");
    const entries = new Map<string, string>();
    const memory = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => {
        entries.set(key, value);
      },
    };
    const storage = { local: memory, session: memory };
    for (const name of ["localStorage", "sessionStorage"] as const) {
      Object.defineProperty(tab.window, name, {
        configurable: true,
        get: () => {
          throw new DOMException("Storage is unavailable.", "SecurityError");
        },
      });
    }
    inTab(tab, () => {
      tab.idle.startSession(IDLE_LOCK_MS, storage);
      tab.stop = tab.idle.watchIdleLock({
        storage,
        holdsKey: () => true,
        onEnd: why => {
          tab.ended.push(why);
        },
      });
    });
    expect(tab.stop).toEqual(expect.any(Function));
    expect(vi.getTimerCount()).toBe(1);
    advance(14 * MINUTE);
    personUses(tab, "keydown");
    advance(2 * MINUTE);
    expect(tab.ended).toEqual([]);
    advance(13 * MINUTE);
    expect(tab.ended).toEqual(["idle"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ends after its own period", async () => {
    const tab = await browser.openTab("A");
    inTab(tab, () => {
      tab.window.sessionStorage.setItem(NONCE_NAME, "the tab's key");
      tab.idle.startSession(5 * MINUTE);
      tab.stop = tab.idle.watchIdleLock({
        onEnd: why => {
          tab.ended.push(why);
        },
        periodMs: 5 * MINUTE,
      });
    });

    advance(5 * MINUTE - 1);
    expect(tab.ended).toEqual([]);
    advance(1);
    expect(tab.ended).toEqual(["idle"]);
  });

  it("starts a new session after its own period", async () => {
    const a = await browser.openTab("A");
    unlock(a);
    const generation = browser.values.get(SESSION_GENERATION_KEY);
    advance(2 * MINUTE);

    const b = await browser.openTab("B");
    inTab(b, () => {
      b.idle.startSession(MINUTE);
    });

    expect(browser.values.get(SESSION_GENERATION_KEY)).not.toBe(generation);
  });

  it("writes nothing while the window does not hold its key, by the app's own test", async () => {
    const tab = await browser.openTab("A");
    let holdsKey = false;
    inTab(tab, () => {
      tab.idle.startSession();
      tab.stop = tab.idle.watchIdleLock({
        onEnd: why => {
          tab.ended.push(why);
        },
        // No key in sessionStorage: the app keeps it elsewhere.
        holdsKey: () => holdsKey,
      });
    });

    advance(MINUTE);
    personUses(tab);
    expect(lastUse()).toBe(at(0));

    holdsKey = true;
    advance(MINUTE);
    personUses(tab);
    expect(lastUse()).toBe(at(2));
  });

  it("keeps a period longer than a timer can wait", async () => {
    const tab = await browser.openTab("A");
    const month = 30 * 24 * 60 * MINUTE;
    inTab(tab, () => {
      tab.window.sessionStorage.setItem(NONCE_NAME, "the tab's key");
      tab.idle.startSession(month);
      tab.stop = tab.idle.watchIdleLock({
        onEnd: why => {
          tab.ended.push(why);
        },
        periodMs: month,
      });
    });

    advance(MINUTE);
    expect(tab.ended).toEqual([]);
    advance(month);
    expect(tab.ended).toEqual(["idle"]);
  });

  it("ignores the options of a second call while it watches", async () => {
    const tab = await browser.openTab("A");
    const stop = unlock(tab);

    const again = inTab(tab, () => tab.idle.watchIdleLock({ onEnd: () => {}, periodMs: MINUTE }));

    expect(again).toBe(stop);
    advance(2 * MINUTE);
    expect(tab.ended).toEqual([]);
    advance(13 * MINUTE);
    expect(tab.ended).toEqual(["idle"]);
  });
});

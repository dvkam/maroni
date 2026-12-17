import { NONCE_NAME } from "../utils/localEncryptionKey";

/**
 * When the open wallet counts as idle, the same in every window of this browser profile.
 *
 * Two facts are shared in localStorage, in two keys:
 * - `SESSION_GENERATION_KEY`, the session every unlocked window belongs to: a random id. An
 *   unlock that finds no live session starts a new one, an unlock that finds one joins it, and
 *   Lock Maroni replaces it with one marked as locked. Each window keeps the id it unlocked under
 *   in its sessionStorage (`TAB_SESSION_KEY`).
 * - `LAST_USE_KEY`, when Maroni was last used in any window: decimal milliseconds since the epoch.
 *
 * A window's session is over when, at a check, the stored id is missing or not its own, or when
 * nothing was used for the period. A window that missed every event meanwhile (frozen, in the
 * back/forward cache, closed and restored) ends at its next check, and a later unlock elsewhere
 * cannot bring it back.
 *
 * Use is a trusted `pointerdown`, `keydown`, `wheel`, `click` or `input`: a person's click, tap,
 * key press, scroll or text, also from assistive technology or voice control. Nothing else extends
 * the session: not pointer movement, focus, a dApp request, a page left open or a script's event.
 * Those, and the window coming back into view (`visibilitychange`, `pageshow`, `resume`, `focus`),
 * only check, and can only end it. The event that finds the session over does nothing else: it is
 * prevented and stopped before any other listener sees it.
 *
 * Timers: one deadline timer, at the last use known here plus the period, which reads the stored
 * values again when it fires; and at most one pending trailing write of the last use. An idle
 * window wakes once per period and writes nothing. A window in use writes at once on its first
 * use, then at most every 30 seconds, and flushes the pending write when it is hidden or left.
 * Nothing is written once this window's session is over, or while it no longer holds its key.
 *
 * Touches `window`, `document` and storage only when called.
 */

/** How long Maroni stays open without use. */
export const IDLE_LOCK_MS = 15 * 60 * 1000;
/** localStorage: when Maroni was last used in any window. */
export const LAST_USE_KEY = "maroni:last-use:v1";
/** localStorage: the session that unlocked windows belong to. */
export const SESSION_GENERATION_KEY = "maroni:session:v1";
/** sessionStorage: the session this window unlocked under. */
export const TAB_SESSION_KEY = "maroni:tab-session:v1";

/** Why a session ended by itself: nothing was used, or Maroni was locked in another window. */
export type SessionEnd = "idle" | "lockedElsewhere";

type IdleStorage = Pick<Storage, "getItem" | "setItem">;

/** Desktop keeps idle records in memory; browser windows share their records by default. */
export type IdleLockStorage = {
  readonly local: IdleStorage;
  readonly session: IdleStorage;
};

const WRITE_INTERVAL_MS = 30_000;
const MOVE_CHECK_INTERVAL_MS = 1000;
// The longest delay a browser keeps as given; a longer one fires at once.
const MAX_TIMER_DELAY_MS = 2_147_483_647;
// The id Lock Maroni stores starts with this. An id without it was started by an unlock that found
// no live session, which tells a window still under the old id that its time was already up.
const LOCKED_PREFIX = "locked-";

const read = (storage: IdleStorage, key: string): string | null => {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

/** Writes and says whether it did; storage that refuses a write is no write. */
const write = (storage: IdleStorage, key: string, value: string): boolean => {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

const parseTime = (raw: string | null): number | null =>
  raw !== null && /^\d{1,16}$/.test(raw) ? Number(raw) : null;

const newGeneration = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");

// A stored time within the period from `now`, capped at `now`; null when missing, garbage or
// later than one period ahead (the clock moved back, or someone wrote a time to keep it open).
const usableTime = (raw: string | null, now: number, periodMs: number): number | null => {
  const time = parseTime(raw);
  return time === null || time > now + periodMs ? null : Math.min(time, now);
};

// The event that finds the session over reaches no other listener. A passive one (wheel, pointer
// movement) can still be stopped, not prevented.
const refuse = (event: Event) => {
  if (event.cancelable && event.type !== "wheel" && event.type !== "pointermove") {
    event.preventDefault();
  }
  event.stopImmediatePropagation();
};

let stopWatching: (() => void) | null = null;

/**
 * Unlocking here: joins the live session, or starts a new one when there is none (no session
 * stored, or nothing used for `periodMs`), and counts as use in every window. Called by every
 * unlock and by a restored backup before its reload, once this window holds its key.
 */
export const startSession = (periodMs: number = IDLE_LOCK_MS, storage?: IdleLockStorage): void => {
  const local = storage?.local ?? window.localStorage;
  const now = Date.now();
  const stored = read(local, SESSION_GENERATION_KEY);
  const last = usableTime(read(local, LAST_USE_KEY), now, periodMs);
  const isLive = stored !== null && last !== null && now - last < periodMs;
  const generation = isLive ? stored : newGeneration();
  if (!isLive) {
    write(local, SESSION_GENERATION_KEY, generation);
  }
  write(storage?.session ?? window.sessionStorage, TAB_SESSION_KEY, generation);
  if (last === null || last < now) {
    write(local, LAST_USE_KEY, String(now));
  }
};

/**
 * Lock Maroni: ends the session in every window. This window stops watching without calling its
 * `onEnd`; the others end with "lockedElsewhere", at once or at their next check.
 */
export const endSessionInEveryTab = (): void => {
  stopWatching?.();
  const local = window.localStorage;
  // A browser that refuses the new id still lets the old one go, which ends the others too.
  if (!write(local, SESSION_GENERATION_KEY, `${LOCKED_PREFIX}${newGeneration()}`)) {
    try {
      local.removeItem(SESSION_GENERATION_KEY);
    } catch {
      // Nothing more this window can do; its own session ends with its key.
    }
  }
  try {
    window.sessionStorage.removeItem(TAB_SESSION_KEY);
  } catch {
    // Its key goes with the rest of its sessionStorage.
  }
};

/**
 * Watches this window's session and calls `onEnd` once when it is over, after it stopped
 * watching. Returns null, and calls nothing, when the session is already over: a reload or a
 * restored tab after the period, after Lock Maroni, or after a change of the stored session.
 * Calling it again while it watches returns the same stop function and adds nothing; the options
 * of that second call are ignored.
 *
 * `periodMs` is the time without use after which the session ends. `holdsKey` says whether this
 * window still holds the key of the open wallet; nothing is written once it does not. The web
 * app's key is in sessionStorage under `NONCE_NAME`, which is the default.
 */
export const watchIdleLock = ({
  onEnd,
  periodMs = IDLE_LOCK_MS,
  holdsKey,
  storage,
}: {
  onEnd: (why: SessionEnd) => void;
  periodMs?: number;
  holdsKey?: () => boolean;
  storage?: IdleLockStorage;
}): (() => void) | null => {
  if (stopWatching !== null) {
    return stopWatching;
  }
  const win = window;
  const doc = win.document;
  const local = storage?.local ?? win.localStorage;
  const session = storage?.session ?? win.sessionStorage;
  const hasKey = holdsKey ?? (() => read(session, NONCE_NAME) !== null);

  const startedAt = Date.now();
  const own = read(session, TAB_SESSION_KEY);
  const shared = usableTime(read(local, LAST_USE_KEY), startedAt, periodMs);
  if (
    own === null ||
    read(local, SESSION_GENERATION_KEY) !== own ||
    shared === null ||
    startedAt - shared >= periodMs
  ) {
    return null;
  }

  // The latest use this window knows of: its own, or another window's read at a check.
  let known = shared;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let pendingWrite: ReturnType<typeof setTimeout> | undefined;
  let lastWriteAt = -Infinity;
  let lastMoveCheck = -Infinity;
  let isOver = false;

  // Reads the shared values now; a number kept from before is not enough.
  const check = (now: number): SessionEnd | null => {
    const raw = read(local, LAST_USE_KEY);
    const time = usableTime(raw, now, periodMs);
    known = Math.min(time === null ? known : Math.max(known, time), now);
    const stored = read(local, SESSION_GENERATION_KEY);
    if (stored === null || stored !== read(session, TAB_SESSION_KEY)) {
      // Lock Maroni, or the wallet removed: locked elsewhere, unless nothing had been used in any
      // window for the period before. A new session another window started is one it found over.
      if (stored === null || stored.startsWith(LOCKED_PREFIX)) {
        return now - known >= periodMs ? "idle" : "lockedElsewhere";
      }
      return "idle";
    }
    if (raw === null) {
      return "idle";
    }
    return now - known >= periodMs ? "idle" : null;
  };

  const arm = (now: number) => {
    clearTimeout(deadline);
    deadline = setTimeout(
      onDeadline,
      Math.min(MAX_TIMER_DELAY_MS, Math.max(0, known + periodMs - now))
    );
  };

  // Never while idle, never once this window's session is over or its key is gone, and never
  // backwards. A write that finds the session over ends it, as every check does.
  const writeLastUse = () => {
    clearTimeout(pendingWrite);
    pendingWrite = undefined;
    if (isOver || !hasKey()) {
      return;
    }
    const now = Date.now();
    const why = check(now);
    if (why !== null) {
      end(why);
      return;
    }
    lastWriteAt = now;
    // A stored time that cannot be used (garbage, or ahead after the clock moved back) is
    // replaced, so that the other windows and the next unlock see this use.
    const stored = usableTime(read(local, LAST_USE_KEY), now, periodMs);
    if (stored === null || stored < known) {
      write(local, LAST_USE_KEY, String(known));
    }
  };

  const flush = () => {
    if (pendingWrite !== undefined) {
      writeLastUse();
    }
  };

  const stop = () => {
    isOver = true;
    clearTimeout(deadline);
    clearTimeout(pendingWrite);
    deadline = undefined;
    pendingWrite = undefined;
    win.removeEventListener("pointerdown", onUse, true);
    win.removeEventListener("keydown", onUse, true);
    win.removeEventListener("click", onUse, true);
    win.removeEventListener("input", onUse, true);
    win.removeEventListener("wheel", onUse, true);
    win.removeEventListener("pointermove", onMove, true);
    win.removeEventListener("focus", onCheck);
    win.removeEventListener("pageshow", onCheck);
    win.removeEventListener("pagehide", flush);
    win.removeEventListener("storage", onStorage);
    doc.removeEventListener("visibilitychange", onVisibility);
    doc.removeEventListener("resume", onCheck);
    if (stopWatching === stop) {
      stopWatching = null;
    }
  };

  const end = (why: SessionEnd) => {
    if (isOver) {
      return;
    }
    stop();
    onEnd(why);
  };

  const onCheck = (event: Event) => {
    const why = check(Date.now());
    if (why !== null) {
      refuse(event);
      end(why);
    }
  };

  function onUse(event: Event) {
    const now = Date.now();
    const why = check(now);
    if (why !== null) {
      refuse(event);
      end(why);
      return;
    }
    // A script's event can end a session that is over, never extend one.
    if (!event.isTrusted) {
      return;
    }
    known = now;
    if (pendingWrite !== undefined) {
      return;
    }
    const wait = lastWriteAt + WRITE_INTERVAL_MS - now;
    // Longer than the interval only when the clock moved back since the last write.
    if (wait <= 0 || wait > WRITE_INTERVAL_MS) {
      writeLastUse();
    } else {
      pendingWrite = setTimeout(writeLastUse, wait);
    }
  }

  function onMove(event: Event) {
    const now = Date.now();
    if (now - lastMoveCheck >= MOVE_CHECK_INTERVAL_MS) {
      lastMoveCheck = now;
      onCheck(event);
    }
  }

  function onVisibility(event: Event) {
    if (doc.visibilityState === "hidden") {
      flush();
    } else {
      onCheck(event);
    }
  }

  // Another window locked (a new id), or the storage was cleared. Writes of the last use are read
  // at the deadline, not here.
  function onStorage(event: StorageEvent) {
    if (event.key === null || event.key === SESSION_GENERATION_KEY) {
      const why = check(Date.now());
      if (why !== null) {
        end(why);
      }
    }
  }

  function onDeadline() {
    deadline = undefined;
    const now = Date.now();
    const why = check(now);
    if (why === null) {
      arm(now);
    } else {
      end(why);
    }
  }

  // Uses, each named so that the catalog of listeners outside JSX can see it
  // (packages/components/src/utils/maroniUiCoverage.test.ts). They are prevented when they find
  // the session over; `wheel` stays passive so that scrolling never waits.
  win.addEventListener("pointerdown", onUse, { capture: true });
  win.addEventListener("keydown", onUse, { capture: true });
  win.addEventListener("click", onUse, { capture: true });
  win.addEventListener("input", onUse, { capture: true });
  win.addEventListener("wheel", onUse, { capture: true, passive: true });
  win.addEventListener("pointermove", onMove, { capture: true, passive: true });
  win.addEventListener("focus", onCheck);
  win.addEventListener("pageshow", onCheck);
  win.addEventListener("pagehide", flush);
  win.addEventListener("storage", onStorage);
  doc.addEventListener("visibilitychange", onVisibility);
  doc.addEventListener("resume", onCheck);
  arm(startedAt);
  stopWatching = stop;
  return stop;
};

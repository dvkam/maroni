import { useSyncExternalStore } from "react";

/**
 * The breakpoints of responsive props, with the window width in CSS pixels from which each one's
 * value applies, in the order of a responsive array. A value holds from its breakpoint upwards
 * until a wider breakpoint gives another one; below the narrowest breakpoint given there is none.
 */
export const BREAKPOINTS = [
  ["base", 0],
  ["sm", 480],
  ["md", 768],
  ["lg", 992],
  ["xl", 1280],
  ["2xl", 1536],
] as const;

export type BreakpointKey = (typeof BREAKPOINTS)[number][0];

/** The index in BREAKPOINTS of the widest breakpoint that a window this wide reaches. */
export const breakpointForWidth = (width: number): number =>
  Math.max(
    0,
    BREAKPOINTS.findLastIndex(([, minWidth]) => width >= minWidth)
  );

const breakpointOfWindow = (): number =>
  typeof window === "undefined" ? 0 : breakpointForWidth(window.innerWidth);

const listeners = new Set<() => void>();
let current = 0;
let stopWatching: (() => void) | undefined;

const update = () => {
  const next = breakpointOfWindow();
  if (next !== current) {
    current = next;
    for (const listener of listeners) {
      listener();
    }
  }
};

// Older browsers have media queries that cannot be listened to with addEventListener.
const canListen = (query: MediaQueryList): boolean =>
  typeof Reflect.get(query, "addEventListener") === "function";

// One media query per breakpoint reports only the moments the window crosses it, where a resize
// listener would run for every pixel of a drag. Where media queries are missing or cannot be
// listened to, resize events stand in.
const watchWindow = (): (() => void) => {
  const queries =
    typeof window.matchMedia === "function"
      ? BREAKPOINTS.slice(1).map(([, minWidth]) => window.matchMedia(`(min-width: ${minWidth}px)`))
      : [];
  if (queries.length === 0 || !queries.every(canListen)) {
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }
  for (const query of queries) {
    query.addEventListener("change", update);
  }
  return () => {
    for (const query of queries) {
      query.removeEventListener("change", update);
    }
  };
};

const subscribe = (listener: () => void) => {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  if (stopWatching === undefined) {
    current = breakpointOfWindow();
    stopWatching = watchWindow();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopWatching?.();
      stopWatching = undefined;
    }
  };
};

// While something watches, the breakpoint is kept up to date without reading the window on every
// render; before that, the window is read.
const readBreakpoint = () => (stopWatching === undefined ? breakpointOfWindow() : current);

const watchNothing = () => () => undefined;
const readBase = () => 0;

/**
 * The index in BREAKPOINTS of the window's breakpoint, and a re-render whenever the window
 * crosses one, as it is resized or a device is rotated. With `isNeeded` false the component
 * neither watches nor re-renders, and gets the base breakpoint. A page rendered without a
 * window, such as on a server, also gets the base breakpoint.
 */
export const useBreakpoint = (isNeeded = true): number =>
  useSyncExternalStore(
    isNeeded ? subscribe : watchNothing,
    isNeeded ? readBreakpoint : readBase,
    readBase
  );

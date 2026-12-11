/** The time as the Security panel reads it. Tests pass a clock they move by hand. */
export type SecurityClock = {
  readonly now: () => number;
  /** Calls `onTick` about once a second until the returned function is called. */
  readonly everySecond: (onTick: () => void) => () => void;
};

const SECOND_MS = 1000;

export const systemClock: SecurityClock = {
  now: () => Date.now(),
  everySecond: onTick => {
    const timer = setInterval(onTick, SECOND_MS);
    return () => clearInterval(timer);
  },
};

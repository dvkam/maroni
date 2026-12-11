/**
 * A clock that a test moves by hand, for components that take one instead of reading the time
 * and setting timers themselves. `advance` moves the time and runs every per-second callback
 * once, so a test of a countdown never waits real time.
 */
export const createManualClock = (startMs: number) => {
  let nowMs = startMs;
  const ticks = new Set<() => void>();

  return {
    now: () => nowMs,
    everySecond: (onTick: () => void) => {
      ticks.add(onTick);
      return () => {
        ticks.delete(onTick);
      };
    },
    advance: (ms: number) => {
      nowMs += ms;
      ticks.forEach(onTick => onTick());
    },
    /** How many callbacks are registered: none once the component has stopped its clock. */
    listeners: () => ticks.size,
  };
};

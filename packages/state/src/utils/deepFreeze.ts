const isPlainOrArray = (value: unknown): value is Record<string, unknown> | unknown[] => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (Array.isArray(value)) {
    return true;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const deeplyFrozen = new WeakSet<object>();

const freezeRecursive = (value: unknown): void => {
  if (!isPlainOrArray(value) || deeplyFrozen.has(value)) {
    return;
  }
  deeplyFrozen.add(value);
  if (!Object.isFrozen(value)) {
    Object.freeze(value);
  }
  const entries = Array.isArray(value) ? value : Object.values(value);
  for (const child of entries) {
    freezeRecursive(child);
  }
};

/**
 * Recursively freezes plain objects and arrays in place.
 * Used in non-production environments to catch accidental reducer/state mutations immediately.
 */
export const deepFreeze = <T>(value: T): T => {
  freezeRecursive(value);
  return value;
};

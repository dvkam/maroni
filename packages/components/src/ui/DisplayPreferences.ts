import { useSyncExternalStore } from "react";

import { readStoredColorMode } from "./ColorModeContext";
import { useMediaQuery } from "./Hooks";
import { browserWindow, localStorageOf } from "./storage";

/*
 * Two states only: Maroni follows the device's reduced-motion setting, or the user asks it to
 * reduce motion always. There is no way to turn motion back on against the device's setting.
 * The stylesheet reads `data-reduce-motion="always"` on <html> next to the media query; see the
 * motion tokens in ui.module.css.
 */
const STORAGE_KEY = "maroni-reduce-motion";
const ALWAYS = "always";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const readAlwaysReduce = (storage: Storage | undefined): boolean => {
  try {
    return storage?.getItem(STORAGE_KEY) === ALWAYS;
  } catch {
    // Ignore storage read failures in restricted environments
    return false;
  }
};

const applyMotionAttribute = (root: HTMLElement, alwaysReduce: boolean) => {
  if (alwaysReduce) {
    root.dataset["reduceMotion"] = ALWAYS;
  } else {
    delete root.dataset["reduceMotion"];
  }
};

/**
 * Puts the stored colour mode and motion setting on the page's root element. The apps call it
 * from their entry file before React renders, so the first frame already shows both.
 */
export const applyStoredDisplayPreferences = (host: Window): void => {
  const storage = localStorageOf(host);
  const root = host.document.documentElement;
  const colorMode = readStoredColorMode(storage);
  if (colorMode !== undefined) {
    root.dataset["theme"] = colorMode;
  }
  applyMotionAttribute(root, readAlwaysReduce(storage));
};

// The attribute is the setting while the page runs: it is applied before the first render and
// changed together with the stored value, and it still holds when storage refuses the write.
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getAlwaysReduce = () =>
  browserWindow()?.document.documentElement.dataset["reduceMotion"] === ALWAYS;

const setAlwaysReduce = (alwaysReduce: boolean) => {
  const host = browserWindow();
  if (host === undefined) {
    return;
  }
  try {
    const storage = localStorageOf(host);
    if (alwaysReduce) {
      storage?.setItem(STORAGE_KEY, ALWAYS);
    } else {
      storage?.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage write failures
  }
  applyMotionAttribute(host.document.documentElement, alwaysReduce);
  for (const listener of listeners) {
    listener();
  }
};

const useMotionSetting = () => {
  const alwaysReduce = useSyncExternalStore(subscribe, getAlwaysReduce, () => false);
  const [systemReduces = false] = useMediaQuery(REDUCED_MOTION_QUERY);
  return { alwaysReduce, systemReduces };
};

/**
 * Whether to reduce motion, by the user's setting or the device's. For motion a stylesheet cannot
 * reach, such as autoplay or smooth scrolling; stylesheets use the motion tokens instead.
 */
export const useReducedMotion = (): boolean => {
  const { alwaysReduce, systemReduces } = useMotionSetting();
  return alwaysReduce || systemReduces;
};

export type ReduceMotionSetting = {
  label: string;
  description: string;
  isChecked: boolean;
  /** The device already reduces motion, so the user's choice makes no difference. */
  isDisabled: boolean;
  setChecked: (checked: boolean) => void;
};

/** The "Reduce motion" switch, with the same words in every app. */
export const useReduceMotionSetting = (): ReduceMotionSetting => {
  const { alwaysReduce, systemReduces } = useMotionSetting();
  return {
    label: "Reduce motion",
    description: systemReduces
      ? "Your device is set to reduce motion, so Maroni already does."
      : "Replaces sliding and zooming with simple fades. Loading spinners still turn.",
    isChecked: alwaysReduce || systemReduces,
    isDisabled: systemReduces,
    setChecked: setAlwaysReduce,
  };
};

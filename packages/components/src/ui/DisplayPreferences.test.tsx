import { mockLocalStorage } from "@maroni/test-utils";
import { act, renderHook } from "@testing-library/react";

import {
  applyStoredDisplayPreferences,
  useReduceMotionSetting,
  useReducedMotion,
} from "./DisplayPreferences";

const root = document.documentElement;

// jsdom has no matchMedia; without one the hooks treat the device as having no preference.
const mockSystemReducesMotion = () => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener: vi.fn<() => void>(),
      removeEventListener: vi.fn<() => void>(),
    }),
  });
};

beforeEach(() => {
  mockLocalStorage();
});

afterEach(() => {
  Reflect.deleteProperty(window, "matchMedia");
  Reflect.deleteProperty(window, "localStorage");
  delete root.dataset["theme"];
  delete root.dataset["reduceMotion"];
});

describe("applyStoredDisplayPreferences", () => {
  it("puts the stored colour mode and motion setting on <html> before anything renders", () => {
    window.localStorage.setItem("maroni-color-mode", "light");
    window.localStorage.setItem("maroni-reduce-motion", "always");

    applyStoredDisplayPreferences(window);

    expect(root).toHaveAttribute("data-theme", "light");
    expect(root).toHaveAttribute("data-reduce-motion", "always");
  });

  it("follows the device when nothing is stored, and leaves the colour mode to the app", () => {
    root.dataset["reduceMotion"] = "always";

    applyStoredDisplayPreferences(window);

    expect(root).not.toHaveAttribute("data-reduce-motion");
    expect(root).not.toHaveAttribute("data-theme");
  });

  it("ignores stored values it does not know", () => {
    window.localStorage.setItem("maroni-color-mode", "sepia");
    window.localStorage.setItem("maroni-reduce-motion", "sometimes");

    applyStoredDisplayPreferences(window);

    expect(root).not.toHaveAttribute("data-theme");
    expect(root).not.toHaveAttribute("data-reduce-motion");
  });

  it("does not throw when the browser refuses storage", () => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get: () => {
        throw new DOMException("Denied", "SecurityError");
      },
    });

    expect(() => applyStoredDisplayPreferences(window)).not.toThrow();
    expect(root).not.toHaveAttribute("data-reduce-motion");
  });
});

describe("useReducedMotion", () => {
  it("is false when neither the setting nor the device asks for less motion", () => {
    const { result } = renderHook(() => useReducedMotion());

    expect(result.current).toBe(false);
  });

  it("is true when the setting is on, and false again when it is turned off", () => {
    const { result } = renderHook(() => ({
      reduced: useReducedMotion(),
      setting: useReduceMotionSetting(),
    }));

    act(() => result.current.setting.setChecked(true));

    expect(result.current.reduced).toBe(true);
    expect(root).toHaveAttribute("data-reduce-motion", "always");
    expect(window.localStorage.getItem("maroni-reduce-motion")).toBe("always");

    act(() => result.current.setting.setChecked(false));

    expect(result.current.reduced).toBe(false);
    expect(root).not.toHaveAttribute("data-reduce-motion");
    expect(window.localStorage.getItem("maroni-reduce-motion")).toBeNull();
  });

  it("is true when the device asks for reduced motion", () => {
    mockSystemReducesMotion();

    const { result } = renderHook(() => useReducedMotion());

    expect(result.current).toBe(true);
  });

  it("is true for a setting applied from storage at start-up", () => {
    window.localStorage.setItem("maroni-reduce-motion", "always");
    applyStoredDisplayPreferences(window);

    const { result } = renderHook(() => useReducedMotion());

    expect(result.current).toBe(true);
  });
});

describe("useReduceMotionSetting", () => {
  it("describes the setting and is off by default", () => {
    const { result } = renderHook(() => useReduceMotionSetting());

    expect(result.current).toMatchObject({
      label: "Reduce motion",
      description: "Replaces sliding and zooming with simple fades. Loading spinners still turn.",
      isChecked: false,
      isDisabled: false,
    });
  });

  it("is on and disabled when the device already reduces motion", () => {
    mockSystemReducesMotion();

    const { result } = renderHook(() => useReduceMotionSetting());

    expect(result.current).toMatchObject({
      description: "Your device is set to reduce motion, so Maroni already does.",
      isChecked: true,
      isDisabled: true,
    });
  });
});

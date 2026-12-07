import { makeStore } from "@maroni/state";

import { renderHook } from "./testUtils";
import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

describe("useReactQueryErrorHandler", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("suppresses error toasts and logging when navigator.onLine is false", () => {
    const store = makeStore();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { result } = renderHook(() => useReactQueryErrorHandler(), { store });
    result.current(new Error("Network offline"));

    expect(store.getState().errors).toHaveLength(0);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("deduplicates identical error instances and resets on falsy error", () => {
    const store = makeStore();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { result } = renderHook(() => useReactQueryErrorHandler(), { store });
    const err = new Error("Transient failure");

    result.current(err);
    result.current(err);
    expect(store.getState().errors).toHaveLength(1);

    result.current(null);
    result.current(err);
    expect(store.getState().errors).toHaveLength(2);
    expect(consoleErrorSpy).toHaveBeenCalledWith(err);
  });
});

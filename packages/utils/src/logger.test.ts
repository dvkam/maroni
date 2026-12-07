import {
  type Logger,
  createCompositeLogger,
  createErrorContextLogger,
  getLogger,
  noopLogger,
  resetLogger,
  setLogger,
} from "./logger";

describe("logger", () => {
  afterEach(() => {
    resetLogger();
  });

  it("defaults to noopLogger and allows replacing and resetting the active sink", () => {
    expect(getLogger()).toBe(noopLogger);

    const custom: Logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      trackEvent: vi.fn(),
      trackView: vi.fn(),
    };
    setLogger(custom);
    expect(getLogger()).toBe(custom);

    getLogger().info("hello", { surface: "web" });
    getLogger().trackEvent?.("button_click", { section: "send" });
    getLogger().trackView?.("/tokens");

    expect(custom.info).toHaveBeenCalledWith("hello", { surface: "web" });
    expect(custom.trackEvent).toHaveBeenCalledWith("button_click", { section: "send" });
    expect(custom.trackView).toHaveBeenCalledWith("/tokens");

    resetLogger();
    expect(getLogger()).toBe(noopLogger);
  });

  it("dispatches ErrorContext entries from createErrorContextLogger", () => {
    const onError = vi.fn();
    const logger = createErrorContextLogger(onError);
    const err = new Error("boom");

    logger.error("render failed", { error: err, stacktrace: "at App" });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "render failed",
        stacktrace: "at App",
      })
    );
  });

  it("fans out to all sinks in createCompositeLogger and isolates failing sinks", () => {
    const failingSink: Logger = {
      debug: () => {
        throw new Error("sink failure");
      },
      info: () => {
        throw new Error("sink failure");
      },
      warn: () => {
        throw new Error("sink failure");
      },
      error: () => {
        throw new Error("sink failure");
      },
      trackEvent: () => {
        throw new Error("sink failure");
      },
      trackView: () => {
        throw new Error("sink failure");
      },
    };
    const healthySink: Logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      trackEvent: vi.fn(),
      trackView: vi.fn(),
    };

    const composite = createCompositeLogger([failingSink, healthySink]);
    composite.debug("d");
    composite.info("i");
    composite.warn("w");
    composite.error("e");
    composite.trackEvent?.("ev", { ok: true });
    composite.trackView?.("/earn");

    expect(healthySink.debug).toHaveBeenCalledWith("d", undefined);
    expect(healthySink.info).toHaveBeenCalledWith("i", undefined);
    expect(healthySink.warn).toHaveBeenCalledWith("w", undefined);
    expect(healthySink.error).toHaveBeenCalledWith("e", undefined);
    expect(healthySink.trackEvent).toHaveBeenCalledWith("ev", { ok: true });
    expect(healthySink.trackView).toHaveBeenCalledWith("/earn");
  });
});

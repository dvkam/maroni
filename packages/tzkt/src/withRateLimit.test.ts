import { CustomError } from "@maroni/utils";

import { AsyncSemaphore, withRateLimit } from "./withRateLimit";

class HTTPErrorMock extends Error {
  status: number;
  data: unknown;
  constructor(status: number, data: unknown) {
    super(`Error ${status}`);
    this.status = status;
    this.data = data;
  }
}

describe("AsyncSemaphore", () => {
  it("enforces max concurrency in FIFO order and releases slots on error", async () => {
    const semaphore = new AsyncSemaphore(2);
    const order: string[] = [];
    let active = 0;
    let maxActive = 0;

    const run = async (id: string, fail = false) => {
      using lease = await semaphore.acquire();
      expect(typeof lease.release).toBe("function");
      active++;
      maxActive = Math.max(maxActive, active);
      order.push(`start:${id}`);
      await new Promise(resolve => {
        setTimeout(resolve, 10);
      });
      active--;
      order.push(`end:${id}`);
      if (fail) {
        throw new Error(`failed:${id}`);
      }
      return id;
    };

    const results = await Promise.allSettled([run("a"), run("b", true), run("c"), run("d")]);

    expect(maxActive).toBe(2);
    expect(order.filter(e => e.startsWith("start:"))).toEqual([
      "start:a",
      "start:b",
      "start:c",
      "start:d",
    ]);
    expect(results.map(r => r.status)).toEqual(["fulfilled", "rejected", "fulfilled", "fulfilled"]);
  });

  it("rejects non-positive concurrency limits", () => {
    expect(() => new AsyncSemaphore(0)).toThrow(RangeError);
    expect(() => new AsyncSemaphore(-1)).toThrow(RangeError);
  });

  it("aborts a queued waiter on AbortSignal without leaking a semaphore slot", async () => {
    const semaphore = new AsyncSemaphore(1);
    const held = await semaphore.acquire();
    const controller = new AbortController();

    const queued = semaphore.acquire(controller.signal);
    controller.abort();

    await expect(queued).rejects.toMatchObject({ name: "AbortError" });

    held.release();
    const next = await semaphore.acquire();
    next.release();
  });
});

describe("withRateLimit", () => {
  describe("retries", () => {
    it("retries the request 3 times", async () => {
      let counter = 0;
      const fn = async () => {
        counter++;
        if (counter < 4) {
          throw new CustomError("Some error");
        }
        return Promise.resolve("success");
      };

      await expect(withRateLimit(fn)).resolves.toEqual("success");
    });

    it("throws if the request fails on the 3rd attempt", async () => {
      let counter = 0;
      const fn = async () => {
        counter++;
        if (counter < 5) {
          throw new CustomError("Some error");
        }
        return Promise.resolve("success");
      };

      await expect(async () => withRateLimit(fn)).rejects.toThrow("Some error");
    });
  });

  describe("errors", () => {
    it("handles common errors", async () => {
      await expect(async () =>
        withRateLimit(async () => Promise.reject(new Error("Some error")))
      ).rejects.toThrow("Some error");
    });

    it("handles tzkt HTTP errors", async () => {
      await expect(async () =>
        withRateLimit(() => {
          throw new HTTPErrorMock(504, "Gateway timeout");
        })
      ).rejects.toThrow("Fetching data from tzkt failed with: 504, Gateway timeout");
    });

    it("serializes structured JSON tzkt error data instead of [object Object]", async () => {
      const fn = vi.fn(() => {
        throw new HTTPErrorMock(400, {
          code: 400,
          errors: { sort: "Sorting by the specified field is not allowed." },
        });
      });

      await expect(async () => withRateLimit(fn)).rejects.toThrow(
        'Fetching data from tzkt failed with: 400, {"code":400,"errors":{"sort":"Sorting by the specified field is not allowed."}}'
      );
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it("still retries 429 rate-limit responses", async () => {
      let attempts = 0;
      const fn = async () => {
        attempts++;
        if (attempts < 3) {
          return Promise.reject(new HTTPErrorMock(429, "Too Many Requests"));
        }
        return Promise.resolve("ok");
      };

      await expect(withRateLimit(fn)).resolves.toBe("ok");
      expect(attempts).toBe(3);
    });
  });

  describe("cancellation", () => {
    it("rejects immediately with AbortError when signal is already aborted", async () => {
      const controller = new AbortController();
      controller.abort();
      const fn = vi.fn(async () => Promise.resolve("ok"));

      await expect(withRateLimit(fn, controller.signal)).rejects.toMatchObject({
        name: "AbortError",
      });
      expect(fn).not.toHaveBeenCalled();
    });

    it("cancels backoff sleep immediately when signal aborts between retries", async () => {
      vi.useFakeTimers();
      try {
        const controller = new AbortController();
        const fn = vi.fn(async () => Promise.reject(new CustomError("Transient failure")));

        const pending = withRateLimit(fn, controller.signal);
        await vi.advanceTimersByTimeAsync(10);
        expect(fn).toHaveBeenCalledTimes(1);

        controller.abort();
        await expect(pending).rejects.toMatchObject({ name: "AbortError" });
        expect(fn).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

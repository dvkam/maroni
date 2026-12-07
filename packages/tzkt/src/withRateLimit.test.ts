import { CustomError } from "@maroni/utils";

import { withRateLimit } from "./withRateLimit";

class HTTPErrorMock extends Error {
  status: number;
  data: unknown;
  constructor(status: number, data: unknown) {
    super(`Error ${status}`);
    this.status = status;
    this.data = data;
  }
}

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
});

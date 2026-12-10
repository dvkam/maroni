import { MAINNET } from "./Network";
import { getProtocolSettings } from "./fetch";

// Fails the way fetch does when its signal aborts: with the abort reason.
const onAbort = (init: RequestInit | undefined, fail: (reason: unknown) => void) => {
  const signal = init?.signal;
  signal?.addEventListener("abort", () => fail(signal.reason));
};

describe("getProtocolSettings", () => {
  const constants = {
    consensus_rights_delay: 2,
    unstake_finalization_delay: 4,
    tz5_account_enable: true,
  };

  it("reads the constants of the head block with a plain GET", async () => {
    const request = vi.spyOn(global, "fetch").mockResolvedValue(Response.json(constants));

    await expect(getProtocolSettings(MAINNET)).resolves.toEqual(constants);

    expect(request).toHaveBeenCalledOnce();
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe(`${MAINNET.rpcUrl}/chains/main/blocks/head/context/constants`);
    // only an abort signal: any header or method beyond a simple request would trigger a preflight
    expect(Object.keys(init ?? {})).toEqual(["signal"]);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("copes with a trailing slash in the RPC url", async () => {
    const request = vi.spyOn(global, "fetch").mockResolvedValue(Response.json(constants));

    await getProtocolSettings({ ...MAINNET, rpcUrl: "https://rpc.example.com//" });

    expect(request.mock.calls[0]?.[0]).toBe(
      "https://rpc.example.com/chains/main/blocks/head/context/constants"
    );
  });

  it("rejects an RPC error", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(new Response("nope", { status: 503 }));

    await expect(getProtocolSettings(MAINNET)).rejects.toThrow(
      "Failed to fetch protocol constants: 503"
    );
  });

  it.each([{}, [], null, { consensus_rights_delay: "2" }])(
    "rejects an unexpected response %j",
    async body => {
      vi.spyOn(global, "fetch").mockResolvedValue(Response.json(body));

      await expect(getProtocolSettings(MAINNET)).rejects.toThrow(
        "Unexpected protocol constants response"
      );
    }
  );

  describe("deadline", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("gives up on a request that never answers after 30 s", async () => {
      vi.spyOn(global, "fetch").mockImplementation(
        async (_url, init) => new Promise<Response>((_resolve, reject) => onAbort(init, reject))
      );
      const result = getProtocolSettings(MAINNET);
      const settled = vi.fn();
      void result.then(settled, settled);

      await vi.advanceTimersByTimeAsync(29_999);
      expect(settled).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      await expect(result).rejects.toThrow("timed out after 30 s");
    });

    it("gives up on a body that stops arriving after 30 s", async () => {
      vi.spyOn(global, "fetch").mockImplementation(async (_url, init) =>
        Promise.resolve(
          new Response(
            new ReadableStream({
              start: controller => onAbort(init, reason => controller.error(reason)),
            })
          )
        )
      );
      const result = getProtocolSettings(MAINNET);
      // asserted below, once the deadline has passed
      void result.catch(() => undefined);

      await vi.advanceTimersByTimeAsync(30_000);
      await expect(result).rejects.toThrow("timed out after 30 s");
    });

    it("clears the deadline once the constants are read", async () => {
      vi.spyOn(global, "fetch").mockResolvedValue(Response.json(constants));

      await expect(getProtocolSettings(MAINNET)).resolves.toEqual(constants);

      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

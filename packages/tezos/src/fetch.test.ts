import { MAINNET } from "./Network";
import { getProtocolSettings } from "./fetch";

describe("getProtocolSettings", () => {
  const constants = {
    consensus_rights_delay: 2,
    unstake_finalization_delay: 4,
    tz5_account_enable: true,
  };

  it("reads the constants of the head block with a plain GET", async () => {
    const request = vi.spyOn(global, "fetch").mockResolvedValue(Response.json(constants));

    await expect(getProtocolSettings(MAINNET)).resolves.toEqual(constants);

    // no init argument: any header or method beyond a simple request would trigger a preflight
    expect(request).toHaveBeenCalledExactlyOnceWith(
      `${MAINNET.rpcUrl}/chains/main/blocks/head/context/constants`
    );
  });

  it("copes with a trailing slash in the RPC url", async () => {
    const request = vi.spyOn(global, "fetch").mockResolvedValue(Response.json(constants));

    await getProtocolSettings({ ...MAINNET, rpcUrl: "https://rpc.example.com//" });

    expect(request).toHaveBeenCalledWith(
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
});

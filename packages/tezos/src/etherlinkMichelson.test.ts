import { afterEach, describe, expect, it, vi } from "vitest";

import { EtherlinkMichelsonNetworks, MAINNET, requireTzktApiUrl } from "./Network";
import { makeToolkit } from "./helpers";
import { readEtherlinkMichelsonAlias, readEtherlinkMichelsonBalance } from "./etherlinkMichelson";

const network = EtherlinkMichelsonNetworks[0]!;
const address = "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb";
const unsupported = "tz491FasxEbqzR2SfjgTPnRyw9JY7og2HZUA";
const signal = new AbortController().signal;

afterEach(() => vi.unstubAllGlobals());

describe("Etherlink Michelson account reads", () => {
  it("returns the exact balance without waiting for or asking for an alias", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(network.chainId))
      .mockResolvedValueOnce(Response.json("12345678901234567"));
    vi.stubGlobal("fetch", request);
    await expect(readEtherlinkMichelsonBalance(network, address, signal)).resolves.toBe(
      "12345678901234567"
    );
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      `${network.rpcUrl}/chains/main/chain_id`,
      `${network.rpcUrl}/chains/main/blocks/head/context/contracts/${address}/balance`,
    ]);
  });

  it("rejects a wrong Michelson chain before requesting any address", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json("NetXFake"));
    vi.stubGlobal("fetch", request);
    await expect(readEtherlinkMichelsonBalance(network, address, signal)).rejects.toThrow(
      "different network"
    );
    expect(request).toHaveBeenCalledOnce();
  });

  it("accepts an alias only from the matching EVM chain", async () => {
    const alias = "0x3c0ee21da093b0aa44c590ba0bb1883ef8080137";
    const response = (chainId: string) =>
      Response.json([
        { jsonrpc: "2.0", id: 2, result: alias },
        { jsonrpc: "2.0", id: 1, result: chainId },
      ]);
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response("0x1"))
      .mockResolvedValueOnce(response(network.evmChainId));
    vi.stubGlobal("fetch", request);
    await expect(readEtherlinkMichelsonAlias(network, address, signal)).resolves.toBeNull();
    await expect(readEtherlinkMichelsonAlias(network, address, signal)).resolves.toBe(alias);
  });

  it("fails closed for unsupported address types and TzKT access", async () => {
    const request = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", request);
    await expect(readEtherlinkMichelsonBalance(network, unsupported, signal)).rejects.toThrow(
      "account type"
    );
    expect(() => requireTzktApiUrl(network)).toThrow("TzKT is unavailable");
    const unknownNetwork = { ...network, name: "unknown" };
    await expect(readEtherlinkMichelsonBalance(unknownNetwork, address, signal)).rejects.toThrow(
      "network is unavailable"
    );
    await expect(readEtherlinkMichelsonAlias(unknownNetwork, address, signal)).rejects.toThrow(
      "network is unavailable"
    );
    expect(request).not.toHaveBeenCalled();
  });

  it("rejects equivalent Etherlink hostnames configured as custom L1 RPCs", async () => {
    await expect(
      makeToolkit({
        type: "fake",
        signer: { pk: "", address: { type: "implicit", pkh: address } },
        network: {
          ...MAINNET,
          name: "custom",
          rpcUrl: "https://Michelson.Etherlink.Mainnet.Octez.io:443",
        },
      })
    ).rejects.toThrow("viewing only");
  });
});

import { InMemorySigner } from "@taquito/signer";
import { TezosToolkit } from "@taquito/taquito";
import { GHOSTNET, MAINNET } from "@maroni/tezos";
import { executeParams } from "@maroni/test-utils";

import { type EstimatedAccountOperations, makeAccountOperations } from "./AccountOperations";
import { NetworkMismatchError, executeOperations } from "./execute";
import { mockImplicitAccount, mockTezOperation } from "./testUtils";

// A public test key from the repository, not a real wallet.
const SECRET_KEY = "edsk3QoqBuvdamxouPhin7swCvkQNgq4jP5KZPbwWNnwdZpSpJiEbq";

const estimatedOn = (network: EstimatedAccountOperations["network"]) => ({
  ...makeAccountOperations(mockImplicitAccount(0), mockImplicitAccount(0), [mockTezOperation(0)]),
  network,
  estimates: [executeParams()],
});

const toolkitFor = (rpcUrl: string) => {
  const toolkit = new TezosToolkit(rpcUrl);
  const signer = new InMemorySigner(SECRET_KEY);
  const sign = vi.spyOn(signer, "sign");
  toolkit.setSignerProvider(signer);
  return { toolkit, sign };
};

beforeEach(() => {
  // No node is reachable: every request the toolkit makes fails, and is recorded.
  vi.mocked(globalThis.fetch).mockReset().mockRejectedValue(new TypeError("fetch failed"));
});

describe("executeOperations", () => {
  it("refuses a toolkit for another network before signing or sending anything", async () => {
    const { toolkit, sign } = toolkitFor(MAINNET.rpcUrl);

    const result = executeOperations(estimatedOn(GHOSTNET), toolkit);

    await expect(result).rejects.toBeInstanceOf(NetworkMismatchError);
    // The app's own networks by their display names, a network the user added as they named it.
    await expect(result).rejects.toThrow(
      "This was prepared on ghostnet, but it is being sent on Mainnet. Nothing was sent. Close this and prepare it again."
    );
    expect(sign).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("does not name a network it cannot tell from the toolkit", async () => {
    const { toolkit } = toolkitFor("https://rpc.example.org");

    await expect(executeOperations(estimatedOn(GHOSTNET), toolkit)).rejects.toThrow(
      "This was prepared on ghostnet, but it is being sent on another network. Nothing was sent. Close this and prepare it again."
    );
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("goes on to the node of the network the operations were estimated on", async () => {
    // Written with a trailing slash, it is still the same node.
    const { toolkit } = toolkitFor(`${GHOSTNET.rpcUrl}/`);

    const result = executeOperations(estimatedOn(GHOSTNET), toolkit);

    await expect(result).rejects.not.toBeInstanceOf(NetworkMismatchError);
    const requested = vi
      .mocked(globalThis.fetch)
      .mock.calls.map(([input]) => (input instanceof Request ? input.url : input.toString()));
    expect(requested.length).toBeGreaterThan(0);
    expect(requested.every(url => url.startsWith(`${GHOSTNET.rpcUrl}/`))).toBe(true);
  });
});

describe("NetworkMismatchError", () => {
  it("asks the dApp to send a request from a dApp again", () => {
    const error = new NetworkMismatchError("ghostnet", "Mainnet").forDApp("Objkt");

    expect(error).toBeInstanceOf(NetworkMismatchError);
    expect(error.message).toBe(
      "This was prepared on ghostnet, but it is being sent on Mainnet. Nothing was sent. Ask Objkt to send it again."
    );
  });
});

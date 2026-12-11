import { DerivationType, LedgerSigner } from "@taquito/ledger-signer";
import { InMemorySigner } from "@taquito/signer";
import { mnemonic1 } from "@maroni/test-utils";

import { defaultDerivationPathTemplate, getDefaultDerivationPath } from "./derivationPathUtils";
import { FakeSigner } from "./fakeSigner";
import { isAccountRevealed } from "./fetch";
import {
  ChainMismatchError,
  SignerMismatchError,
  curveToDerivationType,
  decryptSecretKey,
  derivePublicKeyPair,
  deriveSecretKey,
  fetchChainId,
  generateHash,
  getIPFSurl,
  getProofOfPossessionFromSk,
  getPublicKeyPairFromSk,
  makeSigner,
  makeToolkit,
} from "./helpers";
import { isValidMichelson } from "./michelson";
import { MAINNET, SHADOWNET } from "./Network";
import { mockImplicitAddress } from "./testUtils";
import { type Network } from "./types";

vi.mock("@ledgerhq/hw-transport-webusb", () => ({
  default: {
    list: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({ setScrambleKey: vi.fn() }),
  },
}));

const secretKey = "edsk3QoqBuvdamxouPhin7swCvkQNgq4jP5KZPbwWNnwdZpSpJiEbq";
const blsSecretKey = "BLsk1WMUygAiAwd5FSm5AuBdLzDd3b52JTd5jAVUZN6kzkrYCcjCdW";

// No Ledger is connected in tests: the signer reports the given address, and the prototype is
// restored when the test ends, whether it passed or failed.
const ledgerReportsAddress = (pkh: string) => {
  const spy = vi.spyOn(LedgerSigner.prototype, "publicKeyHash").mockResolvedValue(pkh);
  onTestFinished(() => spy.mockRestore());
};

// Every RPC request is answered with `body`; no request leaves the test.
const rpcAnswers = (body: () => Response) => {
  const request = vi.fn<typeof fetch>(async () => Promise.resolve(body()));
  vi.stubGlobal("fetch", request);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return request;
};

const makeSecretKeyToolkit = async (network: Network) => {
  const { pkh } = await getPublicKeyPairFromSk(secretKey);
  return makeToolkit({
    type: "secret_key",
    network,
    secretKey,
    account: { address: { type: "implicit", pkh } },
  });
};

describe("helpers", () => {
  it("getPublicKeyPairFromSk", async () => {
    const { pkh, pk } = await getPublicKeyPairFromSk(secretKey);

    expect(pkh).toEqual("tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb");
    expect(pk).toEqual("edpkvGfYw3LyB1UcCahKQk4rF2tvbMUk8GFiTuMjL75uGXrpvKXhjn");
  });

  it("getPublicKeyPairFromSk supports tz4 (BLsk)", async () => {
    const { pkh, pk } = await getPublicKeyPairFromSk(blsSecretKey);

    expect(pkh).toEqual("tz4UrZWfN5KBZizAG3xCbgerWUxryeJXFL6X");
    expect(pk).toEqual(
      "BLpk1vkTb4dBfMXByb54fM3WQiCfhDFHnmox1JigiqfugSGRJNpdwBrNugwek5wZKQtfC8j9hFGK"
    );
  });

  it("getProofOfPossessionFromSk returns a BLsig for BLsk and undefined otherwise", async () => {
    const proof = await getProofOfPossessionFromSk(blsSecretKey);
    expect(proof).toMatch(/^BLsig/);
    await expect(getProofOfPossessionFromSk(secretKey)).resolves.toBeUndefined();
  });

  describe("isAccountRevealed", () => {
    it("returns true for a revealed account", async () => {
      const mockResponse = {
        type: "user",
        revealed: true,
      };
      vi.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify(mockResponse)));
      const result = await isAccountRevealed(mockImplicitAddress(0).pkh, MAINNET);
      expect(fetch).toHaveBeenCalledWith(
        `${MAINNET.tzktApiUrl}/v1/accounts/${mockImplicitAddress(0).pkh}?select.fields=type,revealed`
      );
      expect(result).toEqual(true);
    });

    it("returns false for unrevealed account", async () => {
      const mockResponse = {
        type: "user",
        revealed: false,
      };
      vi.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify(mockResponse)));
      const result = await isAccountRevealed(mockImplicitAddress(0).pkh, MAINNET);
      expect(fetch).toHaveBeenCalledWith(
        `${MAINNET.tzktApiUrl}/v1/accounts/${mockImplicitAddress(0).pkh}?select.fields=type,revealed`
      );
      expect(result).toEqual(false);
    });

    it("returns false for empty response", async () => {
      const mockResponse = { type: "empty" };
      vi.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify(mockResponse)));
      const result = await isAccountRevealed(mockImplicitAddress(0).pkh, MAINNET);
      expect(fetch).toHaveBeenCalledWith(
        `${MAINNET.tzktApiUrl}/v1/accounts/${mockImplicitAddress(0).pkh}?select.fields=type,revealed`
      );
      expect(result).toEqual(false);
    });
  });

  describe("isValidMichelson", () => {
    it("returns true for valid expressions", () => {
      expect(isValidMichelson({ prim: "pair" })).toEqual(true);
      expect(isValidMichelson({ prim: "storage", args: [] })).toEqual(true);
    });

    it("returns false for invalid expressions", () => {
      expect(isValidMichelson({})).toEqual(false);
      expect(isValidMichelson({ prim: "lambda", args: {} })).toEqual(false);
    });
  });

  test("generateHash", () => {
    expect(generateHash()).toMatch(/^[0-9a-f]{8}$/);
    expect(generateHash()).not.toEqual(generateHash());
  });

  describe("curveToDerivationPath", () => {
    it.each([
      { curve: "ed25519" as const, type: DerivationType.ED25519 },
      { curve: "secp256k1" as const, type: DerivationType.SECP256K1 },
      { curve: "p256" as const, type: DerivationType.P256 },
    ])("returns the correct derivation path for %s", ({ curve, type }) => {
      expect(curveToDerivationType(curve, DerivationType)).toEqual(type);
    });

    it("throws an error for unsupported curves", () => {
      expect(() => curveToDerivationType("bip25519", DerivationType)).toThrow(
        "bip25519 is not supported in Tezos"
      );
      expect(() => curveToDerivationType("bls", DerivationType)).toThrow(
        "bls (tz4) is not supported on Ledger"
      );
      expect(() => curveToDerivationType("mldsa44", DerivationType)).toThrow(
        "mldsa44 (tz5) is not supported on Ledger"
      );
    });
  });

  describe("makeSigner", () => {
    it.each(["social" as const, "mnemonic" as const, "secret_key" as const])(
      "returns an InMemorySigner for %s config",
      async type => {
        expect(
          await makeSigner({
            type,
            network: MAINNET,
            secretKey,
            account: { address: mockImplicitAddress(0) },
          })
        ).toBeInstanceOf(InMemorySigner);
      }
    );

    it("returns a FakeSigner for fake config", async () => {
      const signer = await makeSigner({
        type: "fake",
        network: MAINNET,
        signer: { pk: "pk", address: mockImplicitAddress(0), proof: "BLsigTestProof" },
      });

      expect(signer).toBeInstanceOf(FakeSigner);
      await expect(signer.publicKey()).resolves.toEqual("pk");
      await expect(signer.publicKeyHash()).resolves.toEqual(mockImplicitAddress(0).pkh);
      if (!(signer instanceof FakeSigner)) {
        throw new Error("Expected a FakeSigner");
      }
      await expect(signer.provePossession()).resolves.toMatchObject({
        prefixSig: "BLsigTestProof",
        sig: "BLsigTestProof",
      });
    });

    it("FakeSigner.provePossession rejects when no proof is provided", async () => {
      const signer = await makeSigner({
        type: "fake",
        network: MAINNET,
        signer: { pk: "pk", address: mockImplicitAddress(0) },
      });

      expect(signer).toBeInstanceOf(FakeSigner);
      if (!(signer instanceof FakeSigner)) {
        throw new Error("Expected a FakeSigner");
      }
      await expect(signer.provePossession()).rejects.toThrow(
        "BLS proof of possession is required to reveal a tz4 account"
      );
    });

    it("returns a LedgerSigner for ledger config", async () => {
      const signer = await makeSigner({
        type: "ledger",
        network: MAINNET,
        account: {
          address: mockImplicitAddress(0),
          derivationPath: defaultDerivationPathTemplate,
          curve: "ed25519",
        },
      });

      expect(signer).toBeInstanceOf(LedgerSigner);
    });
  });

  describe("makeToolkit", () => {
    const otherAccount = { address: mockImplicitAddress(1) };

    it.each(["mnemonic" as const, "secret_key" as const])(
      "refuses a %s key that is not the account's, before anything is signed",
      async type => {
        const result = makeToolkit({ type, network: MAINNET, secretKey, account: otherAccount });

        await expect(result).rejects.toThrow(
          "The saved key for this account doesn't match its address. Nothing was signed."
        );
        await expect(result).rejects.toBeInstanceOf(SignerMismatchError);
      }
    );

    it("refuses a social sign-in that is not the account's", async () => {
      const result = makeToolkit({
        type: "social",
        network: MAINNET,
        secretKey,
        account: otherAccount,
      });

      await expect(result).rejects.toThrow(
        "You're signed in with an account that doesn't own this wallet account. Nothing was signed."
      );
      await expect(result).rejects.toBeInstanceOf(SignerMismatchError);
    });

    it("refuses a Ledger that holds another account", async () => {
      ledgerReportsAddress(mockImplicitAddress(2).pkh);

      const result = makeToolkit({
        type: "ledger",
        network: MAINNET,
        account: {
          address: mockImplicitAddress(0),
          derivationPath: defaultDerivationPathTemplate,
          curve: "ed25519",
        },
      });

      await expect(result).rejects.toThrow(
        "This Ledger doesn't hold the key for this account. Nothing was signed."
      );
      await expect(result).rejects.toBeInstanceOf(SignerMismatchError);
    });

    it("returns a toolkit that signs with the Ledger when it holds the account", async () => {
      ledgerReportsAddress(mockImplicitAddress(0).pkh);

      const toolkit = await makeToolkit({
        type: "ledger",
        network: MAINNET,
        account: {
          address: mockImplicitAddress(0),
          derivationPath: defaultDerivationPathTemplate,
          curve: "ed25519",
        },
      });

      expect(toolkit.signer).toBeInstanceOf(LedgerSigner);
      await expect(toolkit.signer.publicKeyHash()).resolves.toBe(mockImplicitAddress(0).pkh);
    });

    it("returns a toolkit that signs as the account when the key is the account's", async () => {
      const { pkh } = await getPublicKeyPairFromSk(secretKey);

      const toolkit = await makeToolkit({
        type: "secret_key",
        network: MAINNET,
        secretKey,
        account: { address: { type: "implicit", pkh } },
      });

      await expect(toolkit.signer.publicKeyHash()).resolves.toBe(pkh);
    });

    describe("on a network with a recorded chain", () => {
      const customNetwork = {
        ...SHADOWNET,
        name: "custom",
        rpcUrl: "https://rpc.custom.example",
        chainId: SHADOWNET.chainId,
      };
      it("refuses a custom network whose RPC now reports another chain, before anything is signed", async () => {
        const sign = vi.spyOn(InMemorySigner.prototype, "sign");
        onTestFinished(() => sign.mockRestore());
        rpcAnswers(() => Response.json(MAINNET.chainId));

        const result = makeSecretKeyToolkit(customNetwork);

        await expect(result).rejects.toThrow(
          "custom's RPC now points to a different chain. Nothing was sent. Check the RPC in Network settings."
        );
        await expect(result).rejects.toBeInstanceOf(ChainMismatchError);
        expect(sign).not.toHaveBeenCalled();
      });

      it("returns the toolkit when the RPC reports the recorded chain, and asks only once", async () => {
        const request = rpcAnswers(() => Response.json(SHADOWNET.chainId));

        const toolkit = await makeSecretKeyToolkit(customNetwork);

        // Taquito asks again before it signs an operation; the checked answer is reused.
        await expect(toolkit.rpc.getChainId()).resolves.toBe(SHADOWNET.chainId);
        expect(request.mock.calls.map(([url]) => url)).toEqual([
          "https://rpc.custom.example/chains/main/chain_id",
        ]);
      });

      it("refuses a built-in network's RPC on another chain when its chain id is first asked for", async () => {
        const request = rpcAnswers(() => Response.json(SHADOWNET.chainId));
        // A copy of Mainnet stored before chain ids were recorded is checked all the same.
        const toolkit = await makeSecretKeyToolkit({ ...MAINNET, chainId: undefined });

        // Making it asks nothing: the request is the one Taquito makes before it signs.
        expect(request).not.toHaveBeenCalled();
        await expect(toolkit.rpc.getChainId()).rejects.toBeInstanceOf(ChainMismatchError);
        await expect(toolkit.rpc.getChainId()).rejects.toThrow(
          "mainnet's RPC now points to a different chain. Nothing was sent."
        );
        expect(request).toHaveBeenCalledOnce();
      });
    });
  });

  describe("fetchChainId", () => {
    it("returns the chain id the RPC reports", async () => {
      const request = rpcAnswers(() => Response.json(SHADOWNET.chainId));

      await expect(fetchChainId("https://rpc.custom.example")).resolves.toBe(SHADOWNET.chainId);
      expect(request.mock.calls.map(([url]) => url)).toEqual([
        "https://rpc.custom.example/chains/main/chain_id",
      ]);
    });

    it.each([
      { case: "an error", body: () => new Response("not found", { status: 404 }) },
      { case: "something that is not a chain id", body: () => Response.json({ chain: "main" }) },
    ])("refuses an RPC that answers with $case", async ({ body }) => {
      rpcAnswers(body);

      await expect(fetchChainId("https://rpc.custom.example")).rejects.toThrow(
        "Maroni couldn't get a chain ID from this RPC. Check the RPC URL and try again."
      );
    });
  });

  test("deriveSecretKey", async () => {
    expect(await deriveSecretKey(mnemonic1, getDefaultDerivationPath(0), "ed25519")).toEqual(
      "edskRicpWcBughiZrP7jDEXse7gMSwa1HG6CEEHZa9y6eBYfpoAii3BqFdemgfpehhbGjxgkPpECxqcCQReGNLsAsh46TwGDEA"
    );
  });

  test("derivePublicKeyPair", async () => {
    expect(await derivePublicKeyPair(mnemonic1, getDefaultDerivationPath(0), "ed25519")).toEqual({
      pk: "edpkuwYWCugiYG7nMnVUdopFmyc3sbMSiLqsJHTQgGtVhtSdLSw6HG",
      pkh: "tz1UNer1ijeE9ndjzSszRduR3CzX49hoBUB3",
    });

    expect(await derivePublicKeyPair(mnemonic1, getDefaultDerivationPath(0), "secp256k1")).toEqual({
      pk: "sppk7aVaRDWwyLRP3iL79sNavXktYCK8x3i7ywhZC9LAFiqyb4DvJNA",
      pkh: "tz2V1jhdHEHk1WdJyFjEqRKd1HSDXDHRs8RH",
    });
  });

  describe("getIPFSurl", () => {
    it("returns nothing if no URI is provided", () => {
      expect(getIPFSurl(undefined)).toBe(undefined);
    });

    it("converts an IPFS URI to an HTTP one", () => {
      expect(getIPFSurl("ipfs://some/image/uri")).toBe("https://ipfs.io/ipfs/some/image/uri");
    });
  });

  describe("decryptSecretKey", () => {
    const ENCRYPTED_SECRET_KEY =
      "edesk1GXwWmGjXiLHBKxGBxwmNvG21vKBh6FBxc4CyJ8adQQE2avP5vBB57ZUZ93Anm7i4k8RmsHaPzVAvpnHkFF";
    const UNENCRYPTED_SECRET_KEY =
      "edskRk1hRPhBCsGRDfqRBKDY5ecPKLfBhQDC4MvmWwa8i8dXUiGEyWJ7vUDjFo1k59PHfRrQKSEM9ieJNH3FbqrrDFg18ZZorh";

    it("returns the same key if it's not encrypted", async () => {
      await expect(decryptSecretKey(UNENCRYPTED_SECRET_KEY, "")).resolves.toEqual(
        UNENCRYPTED_SECRET_KEY
      );
    });

    it("returns the same key if it's not encrypted when arbitrary password is provided", async () => {
      await expect(decryptSecretKey(UNENCRYPTED_SECRET_KEY, "test pass")).resolves.toEqual(
        UNENCRYPTED_SECRET_KEY
      );
    });

    it("decrypts the key if it's encrypted", async () => {
      await expect(decryptSecretKey(ENCRYPTED_SECRET_KEY, "test")).resolves.toEqual(
        UNENCRYPTED_SECRET_KEY
      );
    });

    it("throws an error if the password is incorrect", async () => {
      await expect(decryptSecretKey(ENCRYPTED_SECRET_KEY, "wrong password")).rejects.toThrow(
        "Key-password pair is invalid"
      );
    });

    it("throws when the key is invalid", async () => {
      await expect(decryptSecretKey(UNENCRYPTED_SECRET_KEY + "asdasd", "")).rejects.toThrow(
        "Invalid secret key: checksum doesn't match"
      );
    });
  });
});

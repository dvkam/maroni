import { type PreapplyResponse } from "@taquito/rpc";
import { TezosToolkit } from "@taquito/taquito";
import { GHOSTNET, makeToolkit, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";
import { SigningType } from "@maroni/utils";

import { findLookalike } from "./addressPoisoning";
import { formatPreflightDisplay } from "./formatPreflight";
import { runOperationPreflight, runPayloadPreflight } from "./preflightChecks";
import { STUB_SIGNATURE } from "./simulateOperations";
import { createThreatList, hashThreatListEntry } from "./threatList";
import { type PreflightContext, type SecurityFinding } from "./types";
import { makeAccountOperations } from "../AccountOperations";
import { type ContractCall, type Operation } from "../Operation";
import { mockImplicitAccount, mockMultisigAccount, mockTezOperation } from "../testUtils";

vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  makeToolkit: vi.fn(),
}));

const owner = mockImplicitAccount(0);
const me = owner.address.pkh;
const friend = mockImplicitAddress(1).pkh;
const stranger = mockImplicitAddress(5).pkh;
const token = mockContractAddress(0);
const exchange = mockContractAddress(1).pkh;

const codes = (report: { findings: readonly SecurityFinding[] }) =>
  report.findings.map(({ code }) => code);

const batch = (...operations: Operation[]) => makeAccountOperations(owner, owner, operations);

const context = (fields: Partial<PreflightContext> = {}): PreflightContext => ({
  network: GHOSTNET,
  trustedAddresses: [{ pkh: me }, { pkh: friend, label: "Alice" }],
  tokenLookup: () => undefined,
  simulateFn: async () => Promise.resolve([]),
  ...fields,
});

const call = (entrypoint: string, args: ContractCall["args"], contract = token): ContractCall => ({
  type: "contract_call",
  contract,
  amount: "0",
  entrypoint,
  args,
});

const operatorUpdate = (action: "add" | "remove", operator: string, tokenId = "0") => ({
  prim: action === "add" ? "Left" : "Right",
  args: [
    {
      prim: "Pair",
      args: [{ string: me }, { prim: "Pair", args: [{ string: operator }, { int: tokenId }] }],
    },
  ],
});

const approve = (spender: string, value: string) =>
  call("approve", { prim: "Pair", args: [{ string: spender }, { int: value }] });

const approvalVerdict = async (operations: Operation[], fields?: Partial<PreflightContext>) => {
  const report = await runOperationPreflight(batch(...operations), context(fields));
  return [report.verdict, ...codes(report)];
};

const lookalikeOf = (pkh: string) => `${pkh.slice(0, 5)}${"x".repeat(27)}${pkh.slice(-4)}`;

const sendTo = (pkh: string): Operation => ({
  type: "tez",
  amount: "1",
  recipient: { type: "implicit", pkh },
});

const originCodes = async (originUrl: string) =>
  codes(await runOperationPreflight(batch(mockTezOperation(1)), context({ originUrl })));

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a hand-written node answer with only the fields that are read
const nodeAnswer = (contents: unknown[]) => ({ contents }) as unknown as PreapplyResponse;

const mockNode = (answer: () => Promise<PreapplyResponse>) => {
  const toolkit = new TezosToolkit(GHOSTNET.rpcUrl);
  const spies = {
    batch: vi.spyOn(toolkit.prepare, "batch").mockResolvedValue({
      opOb: { branch: "BLockHash", contents: [], protocol: "PtProtocol" },
      counter: 1,
    }),
    toForge: vi.spyOn(toolkit.prepare, "toForge"),
    toPreapply: vi.spyOn(toolkit.prepare, "toPreapply"),
    simulateOperation: vi.spyOn(toolkit.rpc, "simulateOperation").mockImplementation(answer),
  };
  vi.spyOn(toolkit.rpc, "getChainId").mockResolvedValue("NetXnHfVqm9iesp");
  vi.mocked(makeToolkit).mockResolvedValue(toolkit);
  return spies;
};

const viaNode = (fields: Partial<PreflightContext> = {}) => {
  const { simulateFn: _simulateFn, ...withoutStub } = context(fields);
  return withoutStub;
};

const hex = (text: string) =>
  Array.from(new TextEncoder().encode(text), byte => byte.toString(16).padStart(2, "0")).join("");

// A packed Micheline string, the form dApps use for messages.
const packed = (text: string) =>
  `0501${(hex(text).length / 2).toString(16).padStart(8, "0")}${hex(text)}`;

const signIn = (site: string, statement = "") =>
  `Tezos Signed Message: ${site} 2026-01-01T00:00:00.000Z ${site} would like you to sign in with ${me}. ${statement}`;

describe("runOperationPreflight", () => {
  describe("token permissions", () => {
    it("recommends blocking an operator grant to an unknown address that stays in place", async () => {
      const report = await runOperationPreflight(
        batch(call("update_operators", [operatorUpdate("add", stranger)])),
        // Having sent to an address before does not make it trusted: anyone can arrange that.
        context({ recentOutgoingAddresses: [{ pkh: stranger }] })
      );

      expect(report.verdict).toBe("block_recommended");
      expect(codes(report)).toEqual(["UNLIMITED_OPERATOR_GRANT"]);
      expect(report.findings[0]?.relatedAddress).toBe(stranger);
    });

    it("warns, and never clears, when the grant is removed again in the same batch", async () => {
      const report = await runOperationPreflight(
        batch(
          call("update_operators", [operatorUpdate("add", exchange, "3")]),
          call("swap", { prim: "Unit" }, mockContractAddress(1)),
          // Written the flat way, `Pair owner operator token_id`: the same value.
          call("update_operators", [
            {
              prim: "Right",
              args: [{ prim: "Pair", args: [{ string: me }, { string: exchange }, { int: "3" }] }],
            },
          ])
        ),
        context()
      );

      expect(report.verdict).toBe("warn");
      expect(codes(report)).toEqual(["TRANSIENT_OPERATOR_GRANT"]);
    });

    it("says nothing about a grant to an address the user trusts", async () => {
      const report = await runOperationPreflight(
        batch(call("update_operators", [operatorUpdate("add", friend)])),
        context()
      );

      expect(report).toEqual({ verdict: "clear", balanceChanges: [], findings: [] });
    });

    it("treats an operator change it cannot read as a grant", async () => {
      const report = await runOperationPreflight(
        batch(call("update_operators", { prim: "Unit" })),
        context()
      );

      expect(report.verdict).toBe("block_recommended");
      expect(codes(report)).toEqual(["UNLIMITED_OPERATOR_GRANT"]);
    });

    it("rates an FA1.2 allowance for an unknown spender by how much it hands over", async () => {
      const balances = new Map([[`${token.pkh}:0`, "1000"]]);
      const unlimited = "340282366920938463463374607431768211456"; // 2^128

      await expect(approvalVerdict([approve(stranger, "500")])).resolves.toEqual([
        "warn",
        "FA12_APPROVE_SPENDER",
      ]);
      await expect(
        approvalVerdict([approve(stranger, "500")], { tokenBalances: balances })
      ).resolves.toEqual(["warn", "FA12_APPROVE_SPENDER"]);
      await expect(
        approvalVerdict([approve(stranger, "1001")], { tokenBalances: balances })
      ).resolves.toEqual(["block_recommended", "FA12_APPROVE_SPENDER"]);
      await expect(approvalVerdict([approve(stranger, unlimited)])).resolves.toEqual([
        "block_recommended",
        "FA12_APPROVE_SPENDER",
      ]);
      // Set and taken back within the batch: still worth a warning.
      await expect(
        approvalVerdict([approve(stranger, unlimited), approve(stranger, "0")])
      ).resolves.toEqual(["warn", "FA12_APPROVE_SPENDER"]);
      await expect(approvalVerdict([approve(friend, unlimited)])).resolves.toEqual(["clear"]);
      // A multisig's `approve` takes a proposal number. It is not an allowance.
      await expect(approvalVerdict([call("approve", { int: "4" })])).resolves.toEqual(["clear"]);
    });
  });

  describe("lookalike addresses", () => {
    it("names the contact a recipient imitates", async () => {
      const report = await runOperationPreflight(batch(sendTo(lookalikeOf(friend))), context());

      expect(report.verdict).toBe("block_recommended");
      expect(codes(report)).toEqual(["ADDRESS_POISONING_MATCH"]);
      expect(report.findings[0]?.relatedAddress).toBe(friend);
      expect(report.findings[0]?.detail).toContain(`Alice (${friend})`);
    });

    it("also compares against addresses the user has sent to before, and accepts the real ones", async () => {
      const recent = { recentOutgoingAddresses: [{ pkh: stranger }] };

      const imitation = await runOperationPreflight(
        batch(sendTo(lookalikeOf(stranger))),
        context(recent)
      );
      const genuine = await runOperationPreflight(
        batch(sendTo(stranger), sendTo(friend)),
        context(recent)
      );

      expect(codes(imitation)).toEqual(["ADDRESS_POISONING_MATCH"]);
      expect(genuine.verdict).toBe("clear");
    });

    it("skips the four-character prefix of a rollup address when comparing beginnings", () => {
      const known = [{ pkh: `txr1ab${"k".repeat(26)}wxyz` }];

      expect(findLookalike(`txr1ab${"q".repeat(26)}wxyz`, known)).toEqual(known[0]);
      // Only the prefix and the end agree: every "txr1" address shares the prefix.
      expect(findLookalike(`txr1cd${"q".repeat(26)}wxyz`, known)).toBeUndefined();
    });
  });

  describe("sites and the scam list", () => {
    it("flags an app address that may imitate another one, encoded or not", async () => {
      await expect(originCodes("https://xn--maron-tta.app")).resolves.toEqual(["HOMOGLYPH_ORIGIN"]);
      // The same name with a Cyrillic "o" (U+043E), which looks identical on screen.
      const cyrillicO = String.fromCodePoint(0x43e);
      await expect(originCodes(`https://mar${cyrillicO}ni.wtf/connect`)).resolves.toEqual([
        "HOMOGLYPH_ORIGIN",
      ]);
      await expect(originCodes("https://app.example.com:8443/path?x=1")).resolves.toEqual([]);
    });

    it("finds listed addresses inside call arguments and listed sites by their parent domain", async () => {
      const threatList = createThreatList({
        addressHashes: [hashThreatListEntry(stranger)],
        domainHashes: [hashThreatListEntry("scam.example")],
      });

      const report = await runOperationPreflight(
        batch(
          call("claim", {
            prim: "Pair",
            args: [{ int: "1" }, [{ prim: "Some", args: [{ string: stranger }] }]],
          })
        ),
        context({ threatList, originUrl: "https://Airdrop.Scam.Example/claim" })
      );

      expect(report.verdict).toBe("block_recommended");
      expect(codes(report)).toEqual(["BLOCKLISTED_ADDRESS", "BLOCKLISTED_ORIGIN"]);
    });
  });

  describe("simulation", () => {
    const dex = mockContractAddress(1).pkh;
    const fa2 = mockContractAddress(2).pkh;
    const fa12 = mockContractAddress(3).pkh;

    const swap = (internalStatus = "applied") =>
      nodeAnswer([
        {
          kind: "transaction",
          source: me,
          destination: dex,
          amount: "1000000",
          parameters: { entrypoint: "swap", value: { prim: "Unit" } },
          metadata: {
            // The fee line. A simulation runs without a real fee, so it is not counted.
            balance_updates: [{ kind: "contract", contract: me, change: "-500" }],
            operation_result: {
              status: "applied",
              balance_updates: [
                { kind: "contract", contract: me, change: "-1000000" },
                { kind: "contract", contract: dex, change: "1000000" },
                { kind: "contract", contract: me, change: "-250", origin: "block" },
              ],
            },
            internal_operation_results: [
              {
                kind: "transaction",
                source: dex,
                destination: fa2,
                parameters: {
                  entrypoint: "transfer",
                  value: [
                    {
                      prim: "Pair",
                      args: [
                        { string: dex },
                        [
                          {
                            prim: "Pair",
                            args: [
                              { string: me },
                              { prim: "Pair", args: [{ int: "7" }, { int: "4200" }] },
                            ],
                          },
                        ],
                      ],
                    },
                  ],
                },
                result: { status: internalStatus },
              },
              {
                kind: "transaction",
                source: dex,
                destination: fa12,
                parameters: {
                  entrypoint: "transfer",
                  value: { prim: "Pair", args: [{ string: me }, { string: dex }, { int: "300" }] },
                },
                result: { status: internalStatus, balance_updates: [] },
              },
            ],
          },
        },
      ]);

    it("shows what the sender gains and loses, taken from the node's own simulation", async () => {
      const node = mockNode(async () => Promise.resolve(swap()));

      const report = await runOperationPreflight(
        batch(call("swap", { prim: "Unit" }, mockContractAddress(1))),
        viaNode({
          tokenLookup: (contract, tokenId) =>
            contract === fa2 && tokenId === "7" ? { symbol: "kUSD", decimals: 2 } : undefined,
        })
      );

      expect(report).toEqual({
        verdict: "clear",
        findings: [],
        balanceChanges: [
          { kind: "tez", symbol: "XTZ", delta: "-1000250", decimals: 6 },
          { kind: "fa2", symbol: "kUSD", contract: fa2, tokenId: "7", delta: "4200", decimals: 2 },
          {
            kind: "fa1.2",
            symbol: "tokens",
            contract: fa12,
            tokenId: "0",
            delta: "-300",
            decimals: 0,
          },
        ],
      });
      expect(node.batch).toHaveBeenCalledTimes(1);
      expect(node.toForge).toHaveBeenCalledTimes(1);
      expect(node.simulateOperation).toHaveBeenCalledExactlyOnceWith({
        operation: { branch: "BLockHash", contents: [], signature: STUB_SIGNATURE },
        chain_id: "NetXnHfVqm9iesp",
      });
      // `toPreapply` would ask the signer to sign, and there is no key at this point.
      expect(node.toPreapply).not.toHaveBeenCalled();

      expect(formatPreflightDisplay(report).rows).toEqual([
        { key: "tez", direction: "out", amount: "−1.00025", symbol: "XTZ" },
        {
          key: `${fa2}:7`,
          direction: "in",
          amount: "+42",
          symbol: "kUSD",
          contract: fa2,
          tokenId: "7",
        },
        {
          key: `${fa12}:0`,
          direction: "out",
          amount: "−300",
          symbol: "tokens",
          contract: fa12,
          tokenId: "0",
        },
      ]);
    });

    it("shows no balance changes at all when the simulation fails, and keeps the other findings", async () => {
      const failures = [
        async () => Promise.reject(new Error("BLS proof of possession is required")),
        // One internal operation did not go through: the rest is not shown either.
        async () => Promise.resolve(swap("backtracked")),
        async () => Promise.resolve(nodeAnswer([{ kind: "transaction" }])),
      ];

      for (const failure of failures) {
        mockNode(failure);
        const report = await runOperationPreflight(
          batch(call("update_operators", [operatorUpdate("add", stranger)])),
          viaNode()
        );

        expect(report.balanceChanges).toEqual([]);
        expect(report.verdict).toBe("block_recommended");
        expect(codes(report)).toEqual(["UNLIMITED_OPERATOR_GRANT", "SIMULATION_UNAVAILABLE"]);
      }
    });

    it("warns instead of clearing when only the simulation is missing", async () => {
      const report = await runOperationPreflight(
        batch(mockTezOperation(1)),
        context({ simulateFn: async () => Promise.reject(new Error("timeout")) })
      );

      expect(report.verdict).toBe("warn");
      expect(formatPreflightDisplay(report)).toMatchObject({
        simulationUnavailable: true,
        requiresAcknowledgement: false,
        rows: [],
      });
    });

    it("does not simulate a multisig proposal, whose operations run later", async () => {
      const simulateFn = vi.fn<NonNullable<PreflightContext["simulateFn"]>>();

      const report = await runOperationPreflight(
        makeAccountOperations(mockMultisigAccount(0), owner, [mockTezOperation(1)]),
        context({ simulateFn })
      );

      expect(codes(report)).toEqual(["SIMULATION_UNAVAILABLE"]);
      expect(report.findings[0]?.detail).toContain("multisig");
      expect(simulateFn).not.toHaveBeenCalled();
    });
  });
});

describe("runPayloadPreflight", () => {
  it("clears readable messages in any language, with no extra step for the user", () => {
    const readable = [
      { payload: hex("Send 10 €"), signingType: SigningType.RAW },
      {
        payload: packed("Tezos Signed Message: app.example.com 2026 Hello"),
        signingType: SigningType.MICHELINE,
      },
    ];

    expect(readable.map(input => runPayloadPreflight(input))).toEqual([
      {
        verdict: "clear",
        findings: [],
        classification: { kind: "utf8_message", text: "Send 10 €" },
      },
      {
        verdict: "clear",
        findings: [],
        classification: {
          kind: "utf8_message",
          text: "Tezos Signed Message: app.example.com 2026 Hello",
        },
      },
    ]);
  });

  it("recognises a sign-in message and reads out who it is for", () => {
    const report = runPayloadPreflight({
      payload: packed(signIn("app.example.com", "I accept the terms.")),
      signingType: SigningType.MICHELINE,
      originUrl: "https://app.example.com",
    });

    expect(report).toEqual({
      verdict: "clear",
      findings: [],
      classification: {
        kind: "siwt",
        domain: "app.example.com",
        address: me,
        statement: "I accept the terms.",
      },
    });
    expect(formatPreflightDisplay(report).requiresAcknowledgement).toBe(false);
  });

  it("checks the site named in a sign-in message like any other site", () => {
    const report = runPayloadPreflight({
      payload: packed(signIn("xn--maron-tta.app")),
      signingType: SigningType.MICHELINE,
    });

    expect(report.verdict).toBe("block_recommended");
    expect(codes(report)).toEqual(["HOMOGLYPH_ORIGIN"]);
    expect(report.classification.kind).toBe("siwt");
  });

  it("warns about data the user cannot read", () => {
    // Packed `Pair 1 2`: structured data, not a string.
    const structured = runPayloadPreflight({
      payload: "05070700010002",
      signingType: SigningType.MICHELINE,
    });
    const binary = runPayloadPreflight({ payload: "fffe00ab", signingType: SigningType.RAW });

    expect([structured.verdict, ...codes(structured)]).toEqual([
      "warn",
      "PACKED_MICHELINE_PAYLOAD",
    ]);
    expect([binary.verdict, ...codes(binary)]).toEqual(["warn", "OPAQUE_HEX_PAYLOAD"]);
    expect(binary.classification).toEqual({ kind: "opaque_hex", byteLength: 4 });
  });

  it("recommends blocking a request to sign an operation as if it were a message", () => {
    const byPrefix = runPayloadPreflight({ payload: "03a1b2c3", signingType: SigningType.RAW });
    const byType = runPayloadPreflight({
      payload: hex("hello"),
      signingType: SigningType.OPERATION,
    });

    for (const report of [byPrefix, byType]) {
      expect(report.verdict).toBe("block_recommended");
      expect(codes(report)).toEqual(["RAW_OPERATION_SIGN_PAYLOAD"]);
      expect(formatPreflightDisplay(report).requiresAcknowledgement).toBe(true);
    }
  });
});

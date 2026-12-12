import { type MichelsonV1Expression, type PreapplyResponse } from "@taquito/rpc";
import { TezosToolkit } from "@taquito/taquito";
import { b58DecodeAddress } from "@taquito/utils";
import { GHOSTNET, makeToolkit, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";
import { SigningType } from "@maroni/utils";

import { findLookalike } from "./addressPoisoning";
import { formatPreflightDisplay } from "./formatPreflight";
import { runOperationPreflight, runPayloadPreflight } from "./preflightChecks";
import { STUB_SIGNATURE } from "./simulateOperations";
import { createThreatList, hashThreatListEntry } from "./threatList";
import { type PreflightContext, type SecurityFinding, type ThreatListAdapter } from "./types";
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

const hex = (text: string) =>
  Array.from(new TextEncoder().encode(text), byte => byte.toString(16).padStart(2, "0")).join("");

type AddressLeaf = { string: string } | { bytes: string };

const leafOf = (address: string | AddressLeaf): AddressLeaf =>
  typeof address === "string" ? { string: address } : address;

/** An address in its binary form, followed by the entrypoint it names, if any. */
const bytesOf = (pkh: string, entrypoint = ""): AddressLeaf => ({
  bytes: `${b58DecodeAddress(pkh)}${hex(entrypoint)}`,
});

const operatorUpdate = (
  action: "add" | "remove",
  operator: string | AddressLeaf,
  tokenId = "0",
  ownerPkh = me
) => ({
  prim: action === "add" ? "Left" : "Right",
  args: [
    {
      prim: "Pair",
      args: [{ string: ownerPkh }, { prim: "Pair", args: [leafOf(operator), { int: tokenId }] }],
    },
  ],
});

const approve = (spender: string | AddressLeaf, value: string) =>
  call("approve", { prim: "Pair", args: [leafOf(spender), { int: value }] });

const UNLIMITED = "340282366920938463463374607431768211456"; // 2^128

const approvalVerdict = async (operations: Operation[], fields?: Partial<PreflightContext>) => {
  const report = await runOperationPreflight(batch(...operations), context(fields));
  return [report.verdict, ...codes(report)];
};

const fa2Transfer = (
  from: AddressLeaf,
  to: AddressLeaf,
  tokenId: string,
  amount: string
): MichelsonV1Expression => [
  {
    prim: "Pair",
    args: [
      from,
      [{ prim: "Pair", args: [to, { prim: "Pair", args: [{ int: tokenId }, { int: amount }] }] }],
    ],
  },
];

const fa12Transfer = (
  from: AddressLeaf,
  to: AddressLeaf,
  amount: string
): MichelsonV1Expression => ({
  prim: "Pair",
  args: [from, { prim: "Pair", args: [to, { int: amount }] }],
});

/** `Pair 0 (Pair 0 (… 0))`, `depth` levels deep. */
const nestedPairs = (depth: number): MichelsonV1Expression => {
  let value: MichelsonV1Expression = { int: "0" };
  for (let level = 0; level < depth; level++) {
    value = { prim: "Pair", args: [{ int: "0" }, value] };
  }
  return value;
};

const unavailable = (): boolean => {
  throw new Error("The list could not be loaded");
};

const failingThreatList: ThreatListAdapter = { hasAddress: unavailable, hasDomain: unavailable };

const lookalikeOf = (pkh: string) => `${pkh.slice(0, 5)}${"x".repeat(27)}${pkh.slice(-4)}`;

const sendTo = (pkh: string): Operation => ({
  type: "tez",
  amount: "1",
  recipient: { type: "implicit", pkh },
});

const originCodes = async (originUrl: string, threatList?: ThreatListAdapter) =>
  codes(
    await runOperationPreflight(
      batch(mockTezOperation(1)),
      context({ originUrl, ...(threatList === undefined ? {} : { threatList }) })
    )
  );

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

const simulateSwap = async () =>
  runOperationPreflight(batch(call("swap", { prim: "Unit" }, mockContractAddress(1))), viaNode());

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
      const unlimited = UNLIMITED;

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

    it("pairs a grant with its removal only when the whole address, entrypoint included, matches", async () => {
      // On chain `KT1…%foo` is another value than `KT1…`: removing it leaves `KT1…` in place.
      const report = await runOperationPreflight(
        batch(
          call("update_operators", [
            operatorUpdate("add", exchange),
            operatorUpdate("remove", `${exchange}%foo`),
          ])
        ),
        context()
      );

      expect(report.verdict).toBe("block_recommended");
      expect(codes(report)).toEqual(["UNLIMITED_OPERATOR_GRANT"]);
      // What is shown is the address itself.
      expect(report.findings[0]?.relatedAddress).toBe(exchange);

      // `%default` names the same value as no entrypoint at all.
      await expect(
        approvalVerdict([
          call("update_operators", [
            operatorUpdate("add", exchange),
            operatorUpdate("remove", `${exchange}%default`),
          ]),
        ])
      ).resolves.toEqual(["warn", "TRANSIENT_OPERATOR_GRANT"]);
      // Setting `KT1…%foo` back to zero does not reset the allowance of `KT1…`.
      await expect(
        approvalVerdict([approve(exchange, UNLIMITED), approve(`${exchange}%foo`, "0")])
      ).resolves.toEqual(["block_recommended", "FA12_APPROVE_SPENDER"]);
      // Whether an address is known is decided on the address alone.
      await expect(
        approvalVerdict([call("update_operators", [operatorUpdate("add", `${friend}%foo`)])])
      ).resolves.toEqual(["clear"]);
    });

    it("reads addresses given as bytes, with and without an entrypoint", async () => {
      // An implicit account granted as bytes and removed as text: the same value.
      await expect(
        approvalVerdict([
          call("update_operators", [
            operatorUpdate("add", bytesOf(stranger)),
            operatorUpdate("remove", stranger),
          ]),
        ])
      ).resolves.toEqual(["warn", "TRANSIENT_OPERATOR_GRANT"]);
      // A contract with an entrypoint, as text and as bytes: the same value.
      await expect(
        approvalVerdict([
          call("update_operators", [
            operatorUpdate("add", `${exchange}%foo`),
            operatorUpdate("remove", bytesOf(exchange, "foo")),
          ]),
        ])
      ).resolves.toEqual(["warn", "TRANSIENT_OPERATOR_GRANT"]);
      // A contract as bytes, removed with an entrypoint: the grant stays.
      await expect(
        approvalVerdict([
          call("update_operators", [
            operatorUpdate("add", bytesOf(exchange)),
            operatorUpdate("remove", bytesOf(exchange, "foo")),
          ]),
        ])
      ).resolves.toEqual(["block_recommended", "UNLIMITED_OPERATOR_GRANT"]);

      const allowance = await runOperationPreflight(
        batch(approve(bytesOf(stranger), UNLIMITED)),
        context()
      );
      expect([allowance.verdict, ...codes(allowance)]).toEqual([
        "block_recommended",
        "FA12_APPROVE_SPENDER",
      ]);
      expect(allowance.findings[0]?.relatedAddress).toBe(stranger);
      await expect(
        approvalVerdict([approve(bytesOf(exchange, "foo"), UNLIMITED), approve(exchange, "0")])
      ).resolves.toEqual(["block_recommended", "FA12_APPROVE_SPENDER"]);
      await expect(
        approvalVerdict([approve(bytesOf(exchange), UNLIMITED), approve(exchange, "0")])
      ).resolves.toEqual(["warn", "FA12_APPROVE_SPENDER"]);
      await expect(approvalVerdict([approve(bytesOf(friend), UNLIMITED)])).resolves.toEqual([
        "clear",
      ]);
    });

    it("does not read an operator update whose owner is not the sender", async () => {
      // A contract with the fields in another order would put the user's own address where
      // the operator goes, and the address that gains control where the owner goes.
      const report = await runOperationPreflight(
        batch(call("update_operators", [operatorUpdate("add", me, "0", stranger)])),
        context()
      );

      expect(report.verdict).toBe("block_recommended");
      expect(codes(report)).toEqual(["UNLIMITED_OPERATOR_GRANT"]);
      expect(formatPreflightDisplay(report).requiresAcknowledgement).toBe(true);
    });

    it("treats an FA1.2 allowance whose amount it cannot read as one that hands over everything", async () => {
      const unreadableAmounts: MichelsonV1Expression[] = [
        { string: "all" },
        { int: "-1" },
        { int: "1e9999999" },
        { int: "1".repeat(81) },
        { prim: "Some", args: [{ int: "1" }] },
      ];
      for (const amount of unreadableAmounts) {
        // Also for an address the user knows: the call is not what it seems to be.
        for (const spender of [stranger, friend]) {
          await expect(
            approvalVerdict([
              call("approve", { prim: "Pair", args: [{ string: spender }, amount] }),
            ])
          ).resolves.toEqual(["block_recommended", "FA12_APPROVE_SPENDER"]);
        }
      }
      // Not the FA1.2 shape: an `approve` of something else.
      await expect(
        approvalVerdict([call("approve", { prim: "Pair", args: [{ int: "4" }, { int: "1" }] })])
      ).resolves.toEqual(["clear"]);
    });

    it("refuses a token id that is not written as plain digits", async () => {
      // BigNumber reads "1e9999999" as an integer with ten million digits.
      await expect(
        approvalVerdict([call("update_operators", [operatorUpdate("add", friend, "1e9999999")])])
      ).resolves.toEqual(["block_recommended", "UNLIMITED_OPERATOR_GRANT"]);
    });
  });

  describe("calls it cannot read", () => {
    it("recommends blocking a call of `default` that picks a branch of the contract's parameter", async () => {
      // A contract without a `%default` annotation takes its whole parameter on `default`, so
      // this can be `update_operators` without saying so.
      const hidden = call("default", {
        prim: "Left",
        args: [
          { prim: "Left", args: [{ prim: "Right", args: [[operatorUpdate("add", stranger)]] }] },
        ],
      });

      const report = await runOperationPreflight(batch(hidden), context());

      expect(report.verdict).toBe("block_recommended");
      expect(codes(report)).toEqual(["UNREADABLE_CONTRACT_CALL"]);
      expect(report.findings[0]?.relatedAddress).toBe(token.pkh);
      expect(report.findings[0]?.detail).toContain("who can move your tokens");
      expect(formatPreflightDisplay(report).requiresAcknowledgement).toBe(true);

      await expect(
        approvalVerdict([call("default", { prim: "Right", args: [{ prim: "Unit" }] })])
      ).resolves.toEqual(["block_recommended", "UNREADABLE_CONTRACT_CALL"]);
      // A plain value for `default`, and calls that name their entrypoint, are read as before.
      await expect(approvalVerdict([call("default", { prim: "Unit" })])).resolves.toEqual([
        "clear",
      ]);
      await expect(
        approvalVerdict([call("bid", { prim: "Left", args: [{ int: "1" }] })])
      ).resolves.toEqual(["clear"]);
    });

    it("recommends blocking, and does not fail, when arguments are nested too deeply or too large", async () => {
      const operations = [
        call("update_operators", [{ prim: "Left", args: [nestedPairs(10_000)] }]),
        call("approve", nestedPairs(10_000)),
        call("claim", nestedPairs(10_000)),
        call(
          "claim",
          Array.from({ length: 60_000 }, () => ({ int: "1" }))
        ),
      ];
      for (const operation of operations) {
        await expect(approvalVerdict([operation])).resolves.toEqual([
          "block_recommended",
          "UNREADABLE_CONTRACT_CALL",
        ]);
      }
      // Nested, but well within what a real parameter does.
      await expect(approvalVerdict([call("claim", nestedPairs(100))])).resolves.toEqual(["clear"]);
    });

    it("recommends blocking when the inspection itself fails", async () => {
      const report = await runOperationPreflight(
        batch(call("update_operators", [operatorUpdate("add", friend)])),
        context({ threatList: failingThreatList })
      );

      expect(report.verdict).toBe("block_recommended");
      expect(codes(report)).toEqual(["UNREADABLE_CONTRACT_CALL"]);
      expect(report.findings[0]?.title).toBe("This operation could not be read");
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

    it("compares the recipients of the token transfers an app asks for", async () => {
      const imitation = { string: lookalikeOf(friend) };
      const transfers = [
        fa2Transfer({ string: me }, imitation, "3", "1"),
        fa12Transfer({ string: me }, imitation, "1"),
      ];

      for (const transfer of transfers) {
        const report = await runOperationPreflight(batch(call("transfer", transfer)), context());

        expect(report.verdict).toBe("block_recommended");
        expect(codes(report)).toEqual(["ADDRESS_POISONING_MATCH"]);
        expect(report.findings[0]?.relatedAddress).toBe(friend);
      }
      await expect(
        approvalVerdict([
          call("transfer", fa2Transfer({ string: me }, { string: friend }, "3", "1")),
        ])
      ).resolves.toEqual(["clear"]);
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
      await expect(originCodes("localhost:3000")).resolves.toEqual([]);
    });

    it("reads a site's address the way a browser does before looking it up", async () => {
      const threatList = createThreatList({
        addressHashes: [],
        domainHashes: [hashThreatListEntry("evil.com")],
      });
      const fullWidthStop = String.fromCodePoint(0xff0e);
      const disguised = [
        "https://evil.com\\@x.com",
        "https://a:b@c@evil.com",
        "https://evil.com.",
        "https://ev%69l.com",
        "//evil.com",
        "HTTPS://EVIL.COM:443/login",
        `https://evil${fullWidthStop}com`,
      ];

      for (const originUrl of disguised) {
        await expect(originCodes(originUrl, threatList)).resolves.toEqual(["BLOCKLISTED_ORIGIN"]);
      }
      await expect(originCodes("https://evil.com.example.org", threatList)).resolves.toEqual([]);
    });

    it("flags a site's address that is not written like a site name", async () => {
      await expect(originCodes(`https://${"a".repeat(250)}.com`)).resolves.toEqual([
        "HOMOGLYPH_ORIGIN",
      ]);
      // "%2F" is a slash once decoded: no site has that in its name.
      await expect(originCodes("https://evil.com%2F.x.com")).resolves.toEqual(["HOMOGLYPH_ORIGIN"]);
      await expect(originCodes("https://evil_com.x.com")).resolves.toEqual(["HOMOGLYPH_ORIGIN"]);
    });

    it("still finds a listed site at the end of a very long address, and shows it shortened", async () => {
      const threatList = createThreatList({
        addressHashes: [],
        domainHashes: [hashThreatListEntry("evil.com")],
      });

      const report = await runOperationPreflight(
        batch(mockTezOperation(1)),
        context({ threatList, originUrl: `https://${"a.".repeat(500_000)}evil.com` })
      );

      expect(codes(report)).toEqual(["BLOCKLISTED_ORIGIN", "HOMOGLYPH_ORIGIN"]);
      expect(report.findings[0]?.detail.length).toBeLessThan(200);
    });

    it("compares the bare address with the scam list, whatever entrypoint it names", async () => {
      const threatList = createThreatList({
        addressHashes: [hashThreatListEntry(stranger)],
        domainHashes: [],
      });

      const report = await runOperationPreflight(
        batch(call("claim", { string: `${stranger}%claim` })),
        context({ threatList })
      );

      expect(codes(report)).toEqual(["BLOCKLISTED_ADDRESS"]);
      expect(report.findings[0]?.relatedAddress).toBe(stranger);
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

    /** A call of `dex` by the user, and the calls `dex` makes in turn. */
    const answerWith = (
      internals: unknown[],
      result: Record<string, unknown> = {},
      before: unknown[] = []
    ) =>
      nodeAnswer([
        ...before,
        {
          kind: "transaction",
          source: me,
          destination: dex,
          amount: "0",
          parameters: { entrypoint: "swap", value: { prim: "Unit" } },
          metadata: {
            operation_result: { status: "applied", ...result },
            internal_operation_results: internals,
          },
        },
      ]);

    const internalCall = (destination: string, entrypoint: string, value: unknown) => ({
      kind: "transaction",
      source: dex,
      destination,
      parameters: { entrypoint, value },
      result: { status: "applied" },
    });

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
        { key: "tez", direction: "out", label: "You send", amount: "1.00025", symbol: "XTZ" },
        {
          key: `${fa2}:7`,
          direction: "in",
          label: "You receive",
          amount: "42",
          symbol: "kUSD",
          contract: fa2,
          tokenId: "7",
        },
        {
          key: `${fa12}:0`,
          direction: "out",
          label: "You send",
          amount: "300",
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
        // A number BigNumber would expand into ten million digits.
        async () =>
          Promise.resolve(
            answerWith([], {
              balance_updates: [{ kind: "contract", contract: me, change: "-1e9999999" }],
            })
          ),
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

    it("reads addresses given as bytes in the transfers contracts make, entrypoint included", async () => {
      mockNode(async () =>
        Promise.resolve(
          answerWith([
            internalCall(fa2, "transfer", fa2Transfer(bytesOf(dex), bytesOf(me), "7", "4200")),
            // Tokens sent to `me%foo` are kept under that value, not under the user's address.
            internalCall(fa2, "transfer", fa2Transfer(bytesOf(dex), bytesOf(me, "foo"), "8", "99")),
            internalCall(fa12, "transfer", fa12Transfer(bytesOf(me), bytesOf(dex), "300")),
          ])
        )
      );

      const report = await simulateSwap();

      expect(report).toEqual({
        verdict: "clear",
        findings: [],
        balanceChanges: [
          {
            kind: "fa2",
            symbol: "tokens",
            contract: fa2,
            tokenId: "7",
            delta: "4200",
            decimals: 0,
          },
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
    });

    it("reads a node answer that starts with a reveal", async () => {
      const reveal = {
        kind: "reveal",
        source: me,
        metadata: {
          // The fee, which is not counted.
          balance_updates: [{ kind: "contract", contract: me, change: "-374" }],
          operation_result: { status: "applied" },
        },
      };
      mockNode(async () =>
        Promise.resolve(
          answerWith(
            [internalCall(fa2, "transfer", fa2Transfer({ string: dex }, { string: me }, "7", "5"))],
            { balance_updates: [{ kind: "contract", contract: me, change: "-20" }] },
            [reveal]
          )
        )
      );

      const report = await simulateSwap();

      expect(formatPreflightDisplay(report)).toMatchObject({
        verdict: "clear",
        simulationUnavailable: false,
        rows: [
          { key: "tez", direction: "out", label: "You send", amount: "0.00002", symbol: "XTZ" },
          { key: `${fa2}:7`, direction: "in", label: "You receive", amount: "5", symbol: "tokens" },
        ],
      });
    });

    it("shows no balance changes when a call of `default` picks a branch it cannot read", async () => {
      const answers = [
        // A contract passes tokens on through `default`: it may be a transfer of the user's.
        async () =>
          Promise.resolve(
            answerWith([
              internalCall(fa2, "default", {
                prim: "Right",
                args: [fa2Transfer({ string: me }, { string: dex }, "7", "4200")],
              }),
            ])
          ),
        // The same in the batch itself.
        async () =>
          Promise.resolve(
            nodeAnswer([
              {
                kind: "transaction",
                source: me,
                destination: fa2,
                parameters: {
                  entrypoint: "default",
                  value: { prim: "Left", args: [{ int: "1" }] },
                },
                metadata: { operation_result: { status: "applied" } },
              },
            ])
          ),
      ];

      for (const answer of answers) {
        mockNode(answer);
        const report = await simulateSwap();

        expect(report.balanceChanges).toEqual([]);
        expect(codes(report)).toEqual(["SIMULATION_UNAVAILABLE"]);
        expect(formatPreflightDisplay(report)).toMatchObject({
          simulationUnavailable: true,
          rows: [],
        });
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

    it("inspects every operation of a multisig proposal, as run by the multisig", async () => {
      const multisig = mockMultisigAccount(3);
      const proposal = (operations: Operation[]) =>
        makeAccountOperations(multisig, owner, operations);

      const report = await runOperationPreflight(
        proposal([
          mockTezOperation(1),
          // The multisig owns the tokens it would hand over.
          call("update_operators", [operatorUpdate("add", stranger, "0", multisig.address.pkh)]),
          sendTo(lookalikeOf(friend)),
        ]),
        context()
      );

      expect(report.verdict).toBe("block_recommended");
      expect(codes(report)).toEqual([
        "UNLIMITED_OPERATOR_GRANT",
        "ADDRESS_POISONING_MATCH",
        "SIMULATION_UNAVAILABLE",
      ]);
      const allowance = await runOperationPreflight(
        proposal([mockTezOperation(1), approve(stranger, UNLIMITED)]),
        context()
      );
      expect(codes(allowance)).toEqual(["FA12_APPROVE_SPENDER", "SIMULATION_UNAVAILABLE"]);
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

  it("recommends blocking a baker's block or attestation, and still clears text that begins with those digits", () => {
    // 11 a block, 12 a pre-attestation, 13 an attestation; 01 and 02 in older protocols.
    const consensus = ["11a1b2c3", "12a1b2c3", "13a1b2c3", "0x13a1b2c3", "01a1b2c3", "02a1b2c3"];

    for (const payload of consensus) {
      for (const signingType of [SigningType.RAW, SigningType.MICHELINE]) {
        const report = runPayloadPreflight({ payload, signingType });

        expect(report.verdict).toBe("block_recommended");
        expect(codes(report)).toEqual(["RAW_OPERATION_SIGN_PAYLOAD"]);
        expect(report.findings[0]?.detail).toContain("baker");
        expect(formatPreflightDisplay(report).requiresAcknowledgement).toBe(true);
      }
    }
    // Text that begins with these digits is written with other bytes ("1" is 31).
    for (const text of ["11 apples", "13", "02 March"]) {
      expect(runPayloadPreflight({ payload: hex(text), signingType: SigningType.RAW })).toEqual({
        verdict: "clear",
        findings: [],
        classification: { kind: "utf8_message", text },
      });
    }
  });

  it("recommends blocking a sign-in message for another site than the one asking", () => {
    const report = runPayloadPreflight({
      payload: packed(signIn("objkt.com")),
      signingType: SigningType.MICHELINE,
      originUrl: "https://evil.example",
    });

    expect(report.verdict).toBe("block_recommended");
    expect(codes(report)).toEqual(["SIGN_IN_SITE_MISMATCH"]);
    expect(report.findings[0]?.detail).toContain("evil.example");
    expect(report.findings[0]?.detail).toContain("objkt.com");
    expect(formatPreflightDisplay(report).requiresAcknowledgement).toBe(true);

    // The same site, written another way.
    const same = runPayloadPreflight({
      payload: packed(signIn("objkt.com")),
      signingType: SigningType.MICHELINE,
      originUrl: "https://OBJKT.com./collection?id=1",
    });
    expect(same.verdict).toBe("clear");
  });

  it("recommends blocking when the payload cannot be checked", () => {
    const report = runPayloadPreflight({
      payload: packed(signIn("objkt.com")),
      signingType: SigningType.MICHELINE,
      originUrl: "https://objkt.com",
      threatList: failingThreatList,
    });

    expect(report.verdict).toBe("block_recommended");
    expect(codes(report)).toEqual(["OPAQUE_HEX_PAYLOAD"]);
    expect(report.classification.kind).toBe("opaque_hex");
  });
});

describe("formatPreflightDisplay", () => {
  it("states the limits of a message check, and nothing that only applies to operations", () => {
    const reports = [
      runPayloadPreflight({ payload: hex("Hello"), signingType: SigningType.RAW }),
      runPayloadPreflight({ payload: "03a1b2c3", signingType: SigningType.RAW }),
      runPayloadPreflight({
        payload: packed(signIn("objkt.com")),
        signingType: SigningType.MICHELINE,
        originUrl: "https://objkt.com",
      }),
    ];

    for (const report of reports) {
      const { disclosure, rows } = formatPreflightDisplay(report);

      expect(disclosure).toBe(
        "This check does not guarantee that signing is safe. It checks whether you are asked to sign a readable message, a sign-in message, or data that could authorise an operation or that a contract could act on, and whether the names of the sites involved use letters that imitate other sites. It cannot tell what a message means to the site that asked, or what that site will do with your signature. Maroni does not yet recognise known scam sites."
      );
      expect(rows).toEqual([]);
    }
  });

  it("states the limits of an operation check", async () => {
    const report = await runOperationPreflight(batch(mockTezOperation(1)), context());

    expect(formatPreflightDisplay(report).disclosure).toBe(
      "This check does not guarantee that signing is safe. The result on chain can differ from this preview. Changes inside a contract other than transfers are not shown. Maroni does not yet recognise known scam sites or addresses."
    );
  });
});

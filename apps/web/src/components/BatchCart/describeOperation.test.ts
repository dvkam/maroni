import {
  type Operation,
  type Token,
  fromRawTokenBalance,
  mockFA2Token,
  mockImplicitAccount,
  mockNFTToken,
} from "@maroni/core";
import { type RawPkh, formatPkh, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";

import { describeOperation } from "./describeOperation";

const sender = mockImplicitAddress(0);
const recipient = mockImplicitAddress(1);
const contract = mockContractAddress(0);

const nameOf = (pkh: RawPkh) => (pkh === recipient.pkh ? "Alice" : formatPkh(pkh));
const say = (operation: Operation, token?: Token) =>
  describeOperation(operation, { nameOf, getToken: () => token });

const fungible = mockFA2Token(0, mockImplicitAccount(0), 1, 4, "KL2", "Klondike2");
const nft = fromRawTokenBalance(mockNFTToken(0, sender.pkh));
if (nft?.type !== "nft") {
  throw new Error("Expected the fixture to be an NFT");
}

describe("describeOperation", () => {
  it.each<[string, Operation, string]>([
    [
      "a tez transfer",
      { type: "tez", amount: "12500000", recipient },
      "Send 12.500000 XTZ to Alice",
    ],
    [
      "a transfer of a token it does not know",
      { type: "fa2", sender, recipient, contract, tokenId: "3", amount: "5" },
      `Send 5 of token 3 at ${formatPkh(contract.pkh)} to Alice`,
    ],
    [
      "an FA1.2 transfer of a token it does not know",
      { type: "fa1.2", sender, recipient, contract, tokenId: "0", amount: "7" },
      `Send 7 of token 0 at ${formatPkh(contract.pkh)} to Alice`,
    ],
    ["a delegation", { type: "delegation", sender, recipient }, "Delegate to Alice"],
    ["an undelegation", { type: "undelegation", sender }, "End delegation"],
    ["a stake", { type: "stake", sender, amount: "1000000" }, "Stake 1.000000 XTZ"],
    ["an unstake", { type: "unstake", sender, amount: "2000000" }, "Unstake 2.000000 XTZ"],
    ["a finalize unstake", { type: "finalize_unstake", sender }, "Finalize unstaked tez"],
    [
      "a contract call without tez",
      { type: "contract_call", contract, amount: "0", entrypoint: "mint", args: { int: "1" } },
      `Call mint on ${formatPkh(contract.pkh)}`,
    ],
    [
      "a contract call with tez",
      { type: "contract_call", contract, amount: "1500000", entrypoint: "buy", args: { int: "1" } },
      `Call buy on ${formatPkh(contract.pkh)} with 1.500000 XTZ`,
    ],
    [
      "an origination",
      { type: "contract_origination", sender, code: [], storage: { int: "0" } },
      "Create a contract",
    ],
  ])("says what %s does", (_, operation, text) => {
    expect(say(operation)).toBe(text);
  });

  it("names a known token by its amount and symbol", () => {
    expect(
      say({ type: "fa2", sender, recipient, contract, tokenId: "0", amount: "123400" }, fungible)
    ).toBe("Send 12.3400 KL2 to Alice");
  });

  it("names an NFT by its count and name", () => {
    expect(say({ type: "fa2", sender, recipient, contract, tokenId: "0", amount: "2" }, nft)).toBe(
      "Send 2 × Tezzardz #10 to Alice"
    );
  });

  it("falls back to the raw amount when a token's decimals cannot be applied", () => {
    const broken = { ...fungible, metadata: { ...fungible.metadata, decimals: "1.5" } };

    expect(
      say({ type: "fa2", sender, recipient, contract, tokenId: "0", amount: "9" }, broken)
    ).toBe(`Send 9 of token 0 at ${formatPkh(contract.pkh)} to Alice`);
  });

  it("does not throw for an operation it does not know", () => {
    // A stored batch written by another version of Maroni may hold a kind this one lacks.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an operation from the future
    const unknown = { type: "smart_rollup_add_messages" } as unknown as Operation;

    expect(say(unknown)).toBe("An operation Maroni cannot describe");
  });
});

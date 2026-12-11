import {
  EtherlinkMichelsonNetworks,
  GHOSTNET,
  MAINNET,
  SHADOWNET,
  isDefault,
  networkDisplayName,
} from "./Network";

describe("Network", () => {
  describe("networkDisplayName", () => {
    it.each([
      { network: MAINNET, name: "Mainnet" },
      { network: SHADOWNET, name: "Shadownet" },
      { network: EtherlinkMichelsonNetworks[0]!, name: "Etherlink Michelson Mainnet" },
      { network: GHOSTNET, name: "ghostnet" },
      { network: { ...SHADOWNET, name: "my Local node" }, name: "my Local node" },
    ])("names $network.name as $name", ({ network, name }) => {
      expect(networkDisplayName(network)).toBe(name);
    });
  });

  describe("isDefault", () => {
    it("returns true for MAINNET and SHADOWNET", () => {
      expect(isDefault(MAINNET)).toBe(true);
      expect(isDefault(SHADOWNET)).toBe(true);
    });

    it("returns false for the sunset ghostnet", () => {
      expect(isDefault(GHOSTNET)).toBe(false);
    });

    it("returns false for custom networks", () => {
      expect(isDefault({ ...MAINNET, name: "custom" })).toEqual(false);
    });
  });
});

import {
  getAddressSchemeBadge,
  isAddressValid,
  isTz4Address,
  isTz5Address,
  isValidContractPkh,
  isValidImplicitPkh,
  isValidSmartRollupPkh,
  parseContractPkh,
  parseImplicitPkh,
  parsePkh,
  parseSmartRollupPkh,
} from "./Address";
import { mockContractAddress, mockImplicitAddress, mockSmartRollupAddress } from "./testUtils";

const TZ4_ADDRESS = "tz4UrZWfN5KBZizAG3xCbgerWUxryeJXFL6X";
const TZ5_ADDRESS = "tz5M24YCr6jPP3Uk5zkiPjtMkWC3tdok7YXg";

describe("Address", () => {
  const addresses = {
    contract: mockContractAddress(0),
    implicit: mockImplicitAddress(0),
    smart_rollup: mockSmartRollupAddress(0),
  };

  describe("parsePkh", () => {
    it.each(Object.entries(addresses))("parses %s address", (_, address) => {
      expect(parsePkh(address.pkh)).toEqual(address);
    });

    it("throws error for invalid address", () => {
      expect(() => parsePkh("invalid")).toThrow("Cannot parse address type: invalid");
    });
  });

  describe("isAddressValid", () => {
    it.each(Object.entries(addresses))("returns true for valid %s address", (_, address) => {
      expect(isAddressValid(address.pkh)).toBe(true);
    });

    it("returns false for invalid address", () => {
      expect(isAddressValid("invalid")).toBe(false);
    });
  });

  describe("isValidContractPkh", () => {
    it.each([
      [true, addresses.contract.pkh],
      [false, addresses.implicit.pkh],
      [false, addresses.smart_rollup.pkh],
      [false, "invalid"],
    ])("returns %s for %s address", (expected, pkh) => {
      expect(isValidContractPkh(pkh)).toBe(expected);
    });
  });

  describe("isValidImplicitPkh", () => {
    it.each([
      [false, addresses.contract.pkh],
      [true, addresses.implicit.pkh],
      [true, TZ4_ADDRESS],
      [true, TZ5_ADDRESS],
      [false, addresses.smart_rollup.pkh],
      [false, "invalid"],
    ])("returns %s for %s address", (expected, pkh) => {
      expect(isValidImplicitPkh(pkh)).toBe(expected);
    });
  });

  describe("tz4 and tz5 helpers", () => {
    it("identifies tz4 addresses", () => {
      expect(isTz4Address(TZ4_ADDRESS)).toBe(true);
      expect(isTz4Address(TZ5_ADDRESS)).toBe(false);
      expect(isTz4Address(addresses.implicit.pkh)).toBe(false);
      expect(isTz4Address("tz4invalid")).toBe(false);
    });

    it("identifies tz5 addresses", () => {
      expect(isTz5Address(TZ5_ADDRESS)).toBe(true);
      expect(isTz5Address(TZ4_ADDRESS)).toBe(false);
      expect(isTz5Address(addresses.implicit.pkh)).toBe(false);
      expect(isTz5Address("tz5invalid")).toBe(false);
    });

    it("returns scheme badge metadata for tz4 and tz5 only", () => {
      expect(getAddressSchemeBadge(TZ4_ADDRESS)).toEqual({ label: "BLS", kind: "bls" });
      expect(getAddressSchemeBadge(TZ5_ADDRESS)).toEqual({
        label: "Post-Quantum, Testnet",
        kind: "post_quantum",
      });
      expect(getAddressSchemeBadge(addresses.implicit.pkh)).toBeNull();
    });

    it("parses tz4 and tz5 via parsePkh and parseImplicitPkh", () => {
      expect(parsePkh(TZ4_ADDRESS)).toEqual({ type: "implicit", pkh: TZ4_ADDRESS });
      expect(parsePkh(TZ5_ADDRESS)).toEqual({ type: "implicit", pkh: TZ5_ADDRESS });
      expect(parseImplicitPkh(TZ4_ADDRESS)).toEqual({ type: "implicit", pkh: TZ4_ADDRESS });
      expect(parseImplicitPkh(TZ5_ADDRESS)).toEqual({ type: "implicit", pkh: TZ5_ADDRESS });
    });
  });

  describe("isValidSmartRollupPkh", () => {
    it.each([
      [false, addresses.contract.pkh],
      [false, addresses.implicit.pkh],
      [true, addresses.smart_rollup.pkh],
      [false, "invalid"],
    ])("returns %s for %s address", (expected, pkh) => {
      expect(isValidSmartRollupPkh(pkh)).toBe(expected);
    });
  });

  describe("parse functions", () => {
    const parseFunctions = {
      parseContractPkh: {
        fn: parseContractPkh,
        validAddress: addresses.contract,
        errorMessage: "Invalid contract address",
      },
      parseImplicitPkh: {
        fn: parseImplicitPkh,
        validAddress: addresses.implicit,
        errorMessage: "Invalid implicit address",
      },
      parseSmartRollupPkh: {
        fn: parseSmartRollupPkh,
        validAddress: addresses.smart_rollup,
        errorMessage: "Invalid smart rollup address",
      },
    };

    it.each(Object.entries(parseFunctions))(
      "%s parses valid address",
      (_, { fn, validAddress }) => {
        expect(fn(validAddress.pkh)).toEqual(validAddress);
      }
    );

    it.each(Object.entries(parseFunctions))(
      "%s throws error for invalid address",
      (_, { fn, errorMessage }) => {
        expect(() => fn("invalid")).toThrow(`${errorMessage}: invalid`);
      }
    );
  });
});

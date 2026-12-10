import { deepFreeze } from "./deepFreeze";

describe("deepFreeze", () => {
  it("freezes nested plain objects and arrays recursively", () => {
    const state = deepFreeze({
      accounts: {
        items: [{ label: "Account 1", tags: ["primary"] }],
      },
      count: 1,
    });

    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(state.accounts)).toBe(true);
    expect(Object.isFrozen(state.accounts.items)).toBe(true);
    expect(Object.isFrozen(state.accounts.items[0])).toBe(true);
    expect(Object.isFrozen(state.accounts.items[0]?.tags)).toBe(true);

    expect(() => {
      state.accounts.items[0]!.label = "Mutated";
    }).toThrow(TypeError);
    expect(() => {
      state.accounts.items[0]!.tags.push("mutated");
    }).toThrow(TypeError);
  });

  it("handles cyclic references and primitives safely", () => {
    expect(deepFreeze(null)).toBeNull();
    expect(deepFreeze("text")).toBe("text");
    expect(deepFreeze(42)).toBe(42);

    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;

    expect(() => deepFreeze(cyclic)).not.toThrow();
    expect(Object.isFrozen(cyclic)).toBe(true);
  });
});

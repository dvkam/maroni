import { useState } from "react";

let lastKey = 0;
const newKey = () => `row-${++lastKey}`;

/**
 * Carries the keys of a list over to its next version: an item keeps its key wherever it moved,
 * and an item that is new, or a second copy of one already there, gets a new key.
 */
export const carryKeys = <T>(
  previous: { readonly items: readonly T[]; readonly keys: readonly string[] },
  items: readonly T[]
): string[] => {
  const taken = new Set<number>();
  return items.map(item => {
    const index = previous.items.findIndex(
      (candidate, position) => candidate === item && !taken.has(position)
    );
    const key = previous.keys[index];
    if (index === -1 || key === undefined) {
      return newKey();
    }
    taken.add(index);
    return key;
  });
};

/**
 * Keys for the rows of a batch. The operations have no ids of their own, but the store keeps an
 * operation's object when the batch is reordered or other items are added or removed, so the
 * object tells which row is which.
 */
export const useRowKeys = (items: readonly unknown[]): readonly string[] => {
  const [state, setState] = useState(() => ({ items, keys: items.map(() => newKey()) }));
  if (state.items === items) {
    return state.keys;
  }
  const keys = carryKeys(state, items);
  setState({ items, keys });
  return keys;
};

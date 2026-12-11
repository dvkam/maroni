import { useSelector } from "@tanstack/react-store";

import type { RootState } from "../store";
import { useMaroniStore } from "../storeContext";

/**
 * Reads a value from the store and re-renders when it changes. "Changes" means `!==` unless
 * `compare` says otherwise; a selector that builds a new array or object on every call should
 * pass one (for example `shallow` from `@tanstack/react-store`).
 */
export const useAppSelector = <TSelected>(
  selector: (state: RootState) => TSelected,
  compare?: (a: TSelected, b: TSelected) => boolean
): TSelected => useSelector(useMaroniStore(), selector, compare ? { compare } : undefined);

import { useMemo } from "react";

import {
  deepMerge,
  useDynamicDrawerContext,
  useDynamicModalContext,
} from "../components/DynamicDisclosure/DynamicDisclosure";

export type MultiFormCache = {
  read: () => Record<string, unknown>;
  commit: (values: Record<string, unknown>) => void;
  mergeDefaults: <T extends Record<string, unknown>>(defaults: T) => T;
  clear: () => void;
};

const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const cloneValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(cloneValue);
  }
  if (isPlainRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneValue(item)]));
  }
  return value;
};

const cloneRecord = (record: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(record).map(([key, item]) => [key, cloneValue(item)]));

export const createMultiFormCache = (target: Record<string, unknown> = {}): MultiFormCache => ({
  read: () => cloneRecord(target),
  commit: values => {
    deepMerge(target, cloneRecord(values));
  },
  mergeDefaults: <T extends Record<string, unknown>>(defaults: T): T => {
    const merged = deepMerge(cloneRecord(defaults), cloneRecord(target));
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- multi-step modal cache is Record<string, unknown> and overrides matching keys on generic default values
    return merged as T;
  },
  clear: () => {
    for (const key of Object.keys(target)) {
      Reflect.deleteProperty(target, key);
    }
  },
});

export const useMultiFormStore = (usedIn?: "drawer" | "modal"): MultiFormCache => {
  const modalContext = useDynamicModalContext();
  const drawerContext = useDynamicDrawerContext();

  const target = usedIn === "drawer" ? drawerContext.formValues : modalContext.formValues;

  return useMemo(() => createMultiFormCache(target), [target]);
};

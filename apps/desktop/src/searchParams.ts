export type AccountsFilterSearch = {
  accounts?: string[];
};

export const parseDesktopSearch = (searchStr: string): Record<string, unknown> => {
  const params = new URLSearchParams(searchStr.startsWith("?") ? searchStr.slice(1) : searchStr);
  const result: Record<string, unknown> = {};
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    result[key] = values.length === 1 ? values[0] : values;
  }
  return result;
};

export const stringifyDesktopSearch = (search: Record<string, unknown>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (value === undefined || value === null) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null) {
          params.append(key, String(item));
        }
      }
    } else {
      params.set(key, String(value));
    }
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
};

export const validateAccountsSearch = (search: Record<string, unknown>): AccountsFilterSearch => {
  const raw = search["accounts"];
  if (typeof raw === "string" && raw.length > 0) {
    return { accounts: [raw] };
  }
  if (Array.isArray(raw)) {
    const accounts = raw.filter(
      (item): item is string => typeof item === "string" && item.length > 0
    );
    if (accounts.length > 0) {
      return { accounts };
    }
  }
  return {};
};

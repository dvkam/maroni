import {
  CONVERSION_MARKER_FIELD,
  DESKTOP_ACCOUNTS_KEY,
  DESKTOP_ROOT_KEY,
  STORAGE_KEY_FIELD,
  desktopLayout,
  holdsPlainWallet,
} from "./desktopLayout";
import { type KeyValueStorage, METADATA_FIELD, type RecordFormat, plainLayout } from "./persistor";
import { type WrappedStorageKey } from "./storageKey";
import { ACCOUNTS_FIELDS_KEPT_IN_MEMORY } from "../reducer";

/**
 * Converts the plain wallet an earlier desktop version stored (`persist:root`,
 * `persist:accounts`) into the encrypted records of ./desktopLayout.ts, as one explicit step that
 * can stop anywhere and be run again:
 *
 * 1. The accounts record is written first, because it carries the wrapped key, with a marker
 *    naming the plain accounts record it was made from (`CONVERSION_MARKER_FIELD`).
 * 2. The root record is written.
 * 3. Both are read back and must open with the key and hold what was meant to be written.
 * 4. Only then are the plain records removed, root first, so that the plain accounts record,
 *    which tells the next start that a conversion is unfinished, goes last.
 *
 * When anything fails it throws a `DesktopConversionError`; no plain record is removed unless
 * both encrypted ones were read back. Run again after
 * stopping at any point, it finishes the same conversion: a desktop accounts record that carries
 * the marker of the plain accounts record still stored is its own earlier result. A plain wallet
 * stored next to a desktop wallet without that marker is someone else's and is never touched.
 *
 * The values are moved as stored, without migrations: opening the converted records runs them as
 * it does for any record of an older version. Nothing here goes through a store, and the store
 * must not be persisted until this step has returned.
 */

export type ConversionResult =
  /** The desktop records hold the plain wallet, and the plain records are gone. */
  | "converted"
  /** No plain wallet with accounts is stored. */
  | "nothingToConvert"
  /**
   * A plain wallet is stored next to a desktop wallet that was not converted from it, after a
   * downgrade for example. Both were left as they are.
   */
  | "keptBeside";

/**
 * A conversion that failed at `step`. Before "remove" it removed nothing; at "remove" only plain
 * records whose encrypted copies were read back may be gone. Running it again is safe.
 */
export class DesktopConversionError extends Error {
  readonly step: "read" | "seal" | "write" | "readBack" | "remove";

  constructor(step: DesktopConversionError["step"], cause: unknown) {
    super(`The wallet could not be encrypted (${step}).`, { cause });
    this.name = "DesktopConversionError";
    this.step = step;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStored = (text: string | null): text is string => typeof text === "string" && text !== "";

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const run = async <T>(
  step: DesktopConversionError["step"],
  action: () => T | Promise<T>
): Promise<T> => {
  try {
    return await action();
  } catch (error) {
    throw new DesktopConversionError(step, error);
  }
};

const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
};

// The fields of a stored record, each stored as a string. Throws when the text is not one.
const storedFields = (text: string): Record<string, string> => {
  const fields: unknown = JSON.parse(text);
  if (!isRecord(fields)) {
    throw new Error("Stored state is not an object.");
  }
  const result: Record<string, string> = {};
  for (const [field, stored] of Object.entries(fields)) {
    if (typeof stored !== "string") {
      throw new Error(`Stored field "${field}" is not serialized.`);
    }
    result[field] = stored;
  }
  return result;
};

// Fields of a plain record that are never carried over: the ones that stay in memory, and the
// two only this step and the desktop records set.
const NOT_CARRIED = new Set<string>([
  ...ACCOUNTS_FIELDS_KEPT_IN_MEMORY,
  STORAGE_KEY_FIELD,
  CONVERSION_MARKER_FIELD,
]);

type SealedRecord = {
  /** The text to store. */
  readonly text: string;
  /** What each field must decode to, the version marker included. */
  readonly values: Readonly<Record<string, unknown>>;
};

/**
 * A record stored in the plain layout, sealed field by field in `format`, with `added` fields
 * set. Its version marker is kept as it was. Throws when the plain record cannot be read.
 */
export const sealPlainRecord = async (
  format: Pick<RecordFormat, "encodeField">,
  plainText: string,
  added: Readonly<Record<string, unknown>> = {}
): Promise<SealedRecord> => {
  const sealed: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  for (const [field, stored] of Object.entries(storedFields(plainText))) {
    if (NOT_CARRIED.has(field)) {
      continue;
    }
    const value: unknown = JSON.parse(stored);
    values[field] = value;
    sealed[field] = field === METADATA_FIELD ? stored : await format.encodeField(field, value);
  }
  for (const [field, value] of Object.entries(added)) {
    values[field] = value;
    sealed[field] = await format.encodeField(field, value);
  }
  return { text: JSON.stringify(sealed), values };
};

// Every field of a stored record, decoded. Throws when one does not open.
const openRecord = async (
  format: Pick<RecordFormat, "decodeField">,
  text: string
): Promise<Record<string, unknown>> => {
  const values: Record<string, unknown> = {};
  for (const [field, stored] of Object.entries(storedFields(text))) {
    values[field] = await format.decodeField(field, stored);
  }
  return values;
};

// Reads a record back and throws unless it opens and holds exactly `expected`.
const checkStored = async (
  storage: KeyValueStorage,
  format: Pick<RecordFormat, "key" | "decodeField">,
  expected: Readonly<Record<string, unknown>>
): Promise<void> => {
  const text = await storage.getItem(format.key);
  if (!isStored(text)) {
    throw new Error(`${format.key} was not stored.`);
  }
  const stored = await openRecord(format, text);
  const fields = Object.keys(expected);
  if (
    Object.keys(stored).length !== fields.length ||
    !fields.every(field => sameJson(stored[field], expected[field]))
  ) {
    throw new Error(`${format.key} does not hold what was written.`);
  }
};

// Keeps a copy of a record this step is about to replace, as the persistor keeps one it cannot
// read. An earlier copy is never replaced: it may be the only one of something.
const setAside = async (storage: KeyValueStorage, key: string, text: string): Promise<void> => {
  const asideKey = `${key}:unreadable`;
  const earlier = await storage.getItem(asideKey);
  if (isStored(earlier)) {
    if (earlier !== text) {
      throw new Error(`${asideKey} already holds another record.`);
    }
    return;
  }
  await storage.setItem(asideKey, text);
};

/**
 * Converts the plain wallet stored in `storage` into desktop records encrypted with `key`, whose
 * wrap is `wrappedKey`. For a wallet found as "earlier" (`readStoredDesktopWallet`) both are new;
 * for one found as "unfinished" they are the stored wrap and the key it opened to. See the
 * comment at the top of this file for the order and for what it guarantees.
 */
export const convertEarlierWallet = async (
  storage: KeyValueStorage,
  key: string,
  wrappedKey: WrappedStorageKey
): Promise<ConversionResult> => {
  const layout = desktopLayout(key);
  const [plainAccounts, plainRoot, desktopAccounts, desktopRoot] = await run("read", async () =>
    Promise.all([
      storage.getItem(plainLayout.accounts.key),
      storage.getItem(plainLayout.root.key),
      storage.getItem(DESKTOP_ACCOUNTS_KEY),
      storage.getItem(DESKTOP_ROOT_KEY),
    ])
  );
  if (!isStored(plainAccounts) || !holdsPlainWallet(plainAccounts)) {
    return "nothingToConvert";
  }
  const marker = await sha256Hex(plainAccounts);
  const accounts = await run("seal", async () =>
    sealPlainRecord(layout.accounts, plainAccounts, {
      [STORAGE_KEY_FIELD]: wrappedKey,
      [CONVERSION_MARKER_FIELD]: marker,
    })
  );
  const root = isStored(plainRoot)
    ? await run("seal", async () => sealPlainRecord(layout.root, plainRoot))
    : null;

  if (isStored(desktopAccounts)) {
    // A desktop wallet exists. Only an earlier run of this same conversion goes on from here.
    const stored = await run("read", async () => openRecord(layout.accounts, desktopAccounts));
    if (!sameJson(stored[STORAGE_KEY_FIELD], wrappedKey)) {
      throw new DesktopConversionError(
        "read",
        new Error("The stored wallet has another wrapped key.")
      );
    }
    if (stored[CONVERSION_MARKER_FIELD] !== marker) {
      return "keptBeside";
    }
  } else {
    if (isStored(desktopRoot)) {
      // No accounts record opens it, so nothing can read it; it is kept all the same.
      await run("write", async () => setAside(storage, DESKTOP_ROOT_KEY, desktopRoot));
    }
    await run("write", async () => {
      await storage.setItem(DESKTOP_ACCOUNTS_KEY, accounts.text);
    });
  }
  if (root !== null) {
    await run("write", async () => {
      await storage.setItem(DESKTOP_ROOT_KEY, root.text);
    });
  }

  await run("readBack", async () => checkStored(storage, layout.accounts, accounts.values));
  if (root !== null) {
    await run("readBack", async () => checkStored(storage, layout.root, root.values));
  }

  await run("remove", async () => {
    if (root !== null) {
      await storage.removeItem(plainLayout.root.key);
    }
    await storage.removeItem(plainLayout.accounts.key);
  });
  return "converted";
};

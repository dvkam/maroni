import {
  CONVERSION_MARKER_FIELD,
  DESKTOP_ACCOUNTS_KEY,
  DESKTOP_ROOT_KEY,
  STORAGE_KEY_FIELD,
  desktopLayout,
  holdsPlainWallet,
  wrappedKeyIn,
} from "./desktopLayout";
import { type KeyValueStorage, METADATA_FIELD, type RecordFormat, plainLayout } from "./persistor";
import { type WrappedStorageKey } from "./storageKey";
import { ACCOUNTS_FIELDS_KEPT_IN_MEMORY } from "../reducer";

/**
 * Converts the plain wallet an earlier desktop version stored (`persist:root`,
 * `persist:accounts`) into the encrypted records of ./desktopLayout.ts, as one explicit step that
 * can stop anywhere and be run again.
 *
 * It first decides, from the least it has to read: the plain `storageKey` field of a desktop
 * accounts record and its sealed conversion marker, never the other fields. Then, for a wallet
 * that is not converted yet:
 *
 * 1. Desktop records that nothing can open (one without a usable wrapped key, a root record
 *    without an accounts record) are copied to a free key of their own and checked there.
 * 2. The accounts record is written first, because it carries the wrapped key, with a marker
 *    naming the plain accounts record it was made from (`CONVERSION_MARKER_FIELD`).
 * 3. The root record is written, when the plain one can be read.
 * 4. What was written is read back and must open with the key and hold what was meant.
 * 5. Only then are the converted plain records removed, root first, so that the plain accounts
 *    record, which tells the next start that a conversion is unfinished, goes last.
 *
 * Run again after stopping at any point, it finishes the same conversion: a desktop accounts
 * record that carries the marker of the plain accounts record still stored is its own earlier
 * result. It then keeps a desktop root record that opens, and writes one only where there is
 * none that opens. A plain wallet next to a desktop wallet without that marker is someone else's
 * and is never touched.
 *
 * What it cannot read it treats as the plain persistor did. A plain root record that cannot be
 * read does not hold up the accounts: they are converted without it, and the plain root stays
 * where it is. A field of the plain accounts record that cannot be read is left out, unless the
 * wallet cannot do without it (`ESSENTIAL_ACCOUNTS_FIELDS`); then nothing is converted. Nothing it
 * did not convert is ever removed. The result says what was left behind.
 *
 * The values are moved as stored, without migrations: opening the converted records runs them as
 * it does for any record of an older version. Nothing here goes through a store, and the store
 * must not be persisted until this step has returned.
 */

export type ConversionResult =
  /** The desktop records hold the plain wallet, and the converted plain records are gone. */
  | {
      readonly kind: "converted";
      /**
       * Why the plain root record is still stored, or null when it is gone or there was none:
       * "unreadable" when it could not be read, so the accounts were converted without it;
       * "differs" when a desktop root record from an earlier run of this conversion opens and
       * holds something else, which is kept.
       */
      readonly plainRootLeft: "unreadable" | "differs" | null;
      /** Fields of the plain accounts record that could not be read, and were left out. */
      readonly droppedAccountsFields: readonly string[];
      /** Keys where desktop records that nothing could open were copied before being replaced. */
      readonly setAside: readonly string[];
    }
  /** No plain wallet with accounts is stored. */
  | { readonly kind: "nothingToConvert" }
  /**
   * A plain wallet is stored next to a desktop wallet that was not converted from it, after a
   * downgrade for example. Both were left as they are.
   */
  | { readonly kind: "keptBeside" };

/**
 * A conversion that failed at `step`. Before "remove" it removed no plain record; at "remove"
 * only plain records whose encrypted copies were read back may be gone. Running it again is safe.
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

const parseOrUndefined = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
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

/**
 * Fields of the plain accounts record the wallet cannot do without, and the form each must have.
 * When one of them cannot be read, nothing is converted:
 * - `items` holds the accounts themselves;
 * - `seedPhrases` and `secretKeys` hold the only copy of the secrets, encrypted with the password;
 *   without them the accounts could not sign, and the wallet could be given a new password that
 *   no secret opens with;
 * - `_persist` holds the version the record was written with, which decides the migrations that
 *   run when it is opened; without it every migration would run again over data that has them.
 * Any other field (the default account, the current account, the alerts) is left out when it
 * cannot be read, as a newer version without it would start.
 */
const ESSENTIAL_ACCOUNTS_FIELDS: ReadonlyMap<string, (value: unknown) => boolean> = new Map<
  string,
  (value: unknown) => boolean
>([
  ["items", (value: unknown) => Array.isArray(value)],
  ["seedPhrases", isRecord],
  ["secretKeys", isRecord],
  [METADATA_FIELD, isRecord],
]);

type SealedRecord = {
  /** The text to store. */
  readonly text: string;
  /** What each field must decode to, the version marker included. */
  readonly values: Readonly<Record<string, unknown>>;
};

// Seals `values` field by field in `format`; the version marker is kept as it was stored.
const sealValues = async (
  format: Pick<RecordFormat, "encodeField">,
  values: Readonly<Record<string, unknown>>,
  storedMetadata: string | undefined
): Promise<SealedRecord> => {
  const sealed: Record<string, string> = {};
  for (const [field, value] of Object.entries(values)) {
    sealed[field] =
      field === METADATA_FIELD && storedMetadata !== undefined
        ? storedMetadata
        : await format.encodeField(field, value);
  }
  return { text: JSON.stringify(sealed), values };
};

/**
 * A record stored in the plain layout, sealed field by field in `format`, with `added` fields
 * set. Its version marker is kept as it was. Throws when any part of the plain record cannot be
 * read: for records this code itself wrote, as a staged backup is.
 */
export const sealPlainRecord = async (
  format: Pick<RecordFormat, "encodeField">,
  plainText: string,
  added: Readonly<Record<string, unknown>> = {}
): Promise<SealedRecord> => {
  const fields = storedFields(plainText);
  const values: Record<string, unknown> = {};
  for (const [field, stored] of Object.entries(fields)) {
    if (!NOT_CARRIED.has(field)) {
      values[field] = JSON.parse(stored);
    }
  }
  return sealValues(format, { ...values, ...added }, fields[METADATA_FIELD]);
};

// The values of a plain root record, or null when it cannot be read: text that is not a JSON
// object, or a field that is not a string of JSON. The plain persistor read such a record as
// nothing at all, and so does this.
const readPlainRoot = (text: string): Record<string, unknown> | null => {
  const fields = parseOrUndefined(text);
  if (!isRecord(fields)) {
    return null;
  }
  const values: Record<string, unknown> = {};
  for (const [field, stored] of Object.entries(fields)) {
    const value = typeof stored === "string" ? parseOrUndefined(stored) : undefined;
    if (value === undefined) {
      return null;
    }
    values[field] = value;
  }
  return values;
};

// The values of a plain accounts record that holds a wallet, and the fields that could not be
// read and were left out. Throws when an essential field cannot be read.
const readPlainAccounts = (
  text: string
): { values: Record<string, unknown>; metadata: string | undefined; dropped: string[] } => {
  const fields: unknown = JSON.parse(text);
  if (!isRecord(fields)) {
    throw new Error("The plain accounts record is not an object.");
  }
  const values: Record<string, unknown> = {};
  const dropped: string[] = [];
  for (const [field, stored] of Object.entries(fields)) {
    if (NOT_CARRIED.has(field)) {
      continue;
    }
    const value = typeof stored === "string" ? parseOrUndefined(stored) : undefined;
    const essential = ESSENTIAL_ACCOUNTS_FIELDS.get(field);
    if (essential !== undefined && (value === undefined || !essential(value))) {
      throw new Error(`The plain accounts field "${field}" cannot be read.`);
    }
    if (value === undefined) {
      dropped.push(field);
    } else {
      values[field] = value;
    }
  }
  const metadata = fields[METADATA_FIELD];
  return { values, metadata: typeof metadata === "string" ? metadata : undefined, dropped };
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

const sameValues = (
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>
): boolean => {
  const fields = Object.keys(b);
  return (
    Object.keys(a).length === fields.length && fields.every(field => sameJson(a[field], b[field]))
  );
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
  if (!sameValues(await openRecord(format, text), expected)) {
    throw new Error(`${format.key} does not hold what was written.`);
  }
};

// The conversion marker of a desktop accounts record, read from that one field alone; undefined
// when there is none or it does not open with the key.
const markerIn = async (
  format: Pick<RecordFormat, "decodeField">,
  text: string
): Promise<unknown> => {
  const fields = parseOrUndefined(text);
  const stored = isRecord(fields) ? fields[CONVERSION_MARKER_FIELD] : undefined;
  if (typeof stored !== "string") {
    return undefined;
  }
  try {
    const marker: unknown = await format.decodeField(CONVERSION_MARKER_FIELD, stored);
    return marker;
  } catch {
    return undefined;
  }
};

/**
 * Copies a record this step is about to replace or remove to a key of its own:
 * `<key>:unreadable`, or the first free `<key>:unreadable:<n>`, as the persistor keeps a record
 * it cannot read. A key that already holds this very text is used again, so a run that stopped
 * here makes no second copy. Resolves with the key once the copy has been read back.
 */
export const setAsideRecord = async (
  storage: KeyValueStorage,
  key: string,
  text: string
): Promise<string> => {
  for (let copy = 1; copy < Number.MAX_SAFE_INTEGER; copy++) {
    const asideKey = copy === 1 ? `${key}:unreadable` : `${key}:unreadable:${copy}`;
    const earlier = await storage.getItem(asideKey);
    if (earlier === text) {
      return asideKey;
    }
    if (!isStored(earlier)) {
      await storage.setItem(asideKey, text);
      if ((await storage.getItem(asideKey)) !== text) {
        throw new Error(`${asideKey} does not hold the copy just written.`);
      }
      return asideKey;
    }
  }
  throw new Error(`No free key to keep a copy of ${key}.`);
};

/**
 * Converts the plain wallet stored in `storage` into desktop records encrypted with `key`, whose
 * wrap is `wrappedKey`. For a wallet found as "earlier" (`readStoredDesktopWallet`) both are new;
 * for one found as "unfinished" they are the stored wrap and the key it opened to. See the
 * comment at the top of this file for the order and for what it guarantees.
 *
 * PRECONDITION, which this cannot check: `key` must be the key `wrappedKey` opens to. Telling
 * that needs the password, which this never sees. A caller that passes another key stores a
 * wallet that nothing opens; the vault passes the pair it has just made, or the key it has just
 * unwrapped from this very wrap.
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
    return { kind: "nothingToConvert" };
  }
  const marker = await sha256Hex(plainAccounts);

  // Decide first, from the wrap and the marker alone.
  const storedWrap = isStored(desktopAccounts) ? wrappedKeyIn(desktopAccounts) : null;
  const resuming = storedWrap !== null;
  if (storedWrap !== null) {
    if (!sameJson(storedWrap, wrappedKey)) {
      throw new DesktopConversionError(
        "read",
        new Error("The stored wallet has another wrapped key.")
      );
    }
    if (desktopAccounts === null || (await markerIn(layout.accounts, desktopAccounts)) !== marker) {
      return { kind: "keptBeside" };
    }
  }

  // Going on: seal what can be read.
  const plainAccountsRead = await run("seal", () => readPlainAccounts(plainAccounts));
  const accounts = await run("seal", async () =>
    sealValues(
      layout.accounts,
      {
        ...plainAccountsRead.values,
        [STORAGE_KEY_FIELD]: wrappedKey,
        [CONVERSION_MARKER_FIELD]: marker,
      },
      plainAccountsRead.metadata
    )
  );
  const plainRootValues = isStored(plainRoot) ? readPlainRoot(plainRoot) : null;
  const root =
    plainRootValues === null || !isStored(plainRoot)
      ? null
      : await run("seal", async () =>
          sealValues(layout.root, plainRootValues, storedFields(plainRoot)[METADATA_FIELD])
        );

  const setAside: string[] = [];
  const keepCopy = async (recordKey: string, text: string) => {
    setAside.push(await run("write", async () => setAsideRecord(storage, recordKey, text)));
  };
  // Whether the desktop root record now holds the plain root, so that the plain one may go.
  let rootConverted = false;

  if (resuming) {
    // An earlier run of this conversion wrote the accounts record. A root record that opens is
    // kept as it is: it was written from a plain root that may be gone by now.
    const storedRoot = isStored(desktopRoot)
      ? await openRecord(layout.root, desktopRoot).catch(() => null)
      : null;
    if (storedRoot !== null) {
      rootConverted = root !== null && sameValues(storedRoot, root.values);
    } else if (root !== null) {
      if (isStored(desktopRoot)) {
        await keepCopy(DESKTOP_ROOT_KEY, desktopRoot);
      }
      await run("write", async () => {
        await storage.setItem(DESKTOP_ROOT_KEY, root.text);
      });
      rootConverted = true;
    }
  } else {
    // Nothing opens these: a desktop accounts record without a usable wrap, and any desktop root.
    if (isStored(desktopAccounts)) {
      await keepCopy(DESKTOP_ACCOUNTS_KEY, desktopAccounts);
    }
    if (isStored(desktopRoot)) {
      await keepCopy(DESKTOP_ROOT_KEY, desktopRoot);
      await run("write", async () => {
        await storage.removeItem(DESKTOP_ROOT_KEY);
      });
    }
    await run("write", async () => {
      await storage.setItem(DESKTOP_ACCOUNTS_KEY, accounts.text);
    });
    if (root !== null) {
      await run("write", async () => {
        await storage.setItem(DESKTOP_ROOT_KEY, root.text);
      });
      rootConverted = true;
    }
  }

  await run("readBack", async () => checkStored(storage, layout.accounts, accounts.values));
  if (rootConverted && root !== null) {
    await run("readBack", async () => checkStored(storage, layout.root, root.values));
  }

  await run("remove", async () => {
    if (rootConverted) {
      await storage.removeItem(plainLayout.root.key);
    }
    await storage.removeItem(plainLayout.accounts.key);
  });
  return {
    kind: "converted",
    plainRootLeft:
      !isStored(plainRoot) || rootConverted ? null : root === null ? "unreadable" : "differs",
    droppedAccountsFields: plainAccountsRead.dropped,
    setAside,
  };
};

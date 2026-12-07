export type TzelViewStatus = {
  scanned: number;
  notes: {
    index: number;
    addressIndex: number;
    commitment: string;
    valueMutez: bigint;
  }[];
  incomingTotalMutez: bigint;
  spendStatus: "unavailable_without_spend_key";
};

const statusFields = new Set([
  "mode",
  "scanned",
  "tracked",
  "incoming_total",
  "outgoing_total",
  "spend_status",
  "notes",
]);
const noteFields = new Set(["index", "addr_index", "cm", "value", "memo"]);
const amountFields = new Set(["incoming_total", "outgoing_total", "value"]);
const maxNoteValue = (1n << 64n) - 1n;
const maxTotal = (1n << 128n) - 1n;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isIndex = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

const readAmount = (key: string, value: unknown, context?: { source: string }): unknown => {
  if (!amountFields.has(key) || typeof value !== "number") {
    return value;
  }
  const source = context?.source ?? (Number.isSafeInteger(value) ? String(value) : "");
  // The upstream wallet serializes u64 and u128 amounts as JSON numbers.
  // Read their original digits so a large amount cannot be rounded silently.
  return /^\d{1,39}$/.test(source) ? BigInt(source) : value;
};

/** Read the sanitized JSON printed by `tzel-wallet watch show`. */
export const parseTzelViewStatus = (json: string): TzelViewStatus => {
  let status: unknown;
  try {
    status = JSON.parse(json, readAmount);
  } catch {
    throw new Error("Choose the JSON output from tzel-wallet watch show.");
  }

  if (
    !isRecord(status) ||
    Object.keys(status).some(key => !statusFields.has(key)) ||
    status["mode"] !== "view" ||
    status["spend_status"] !== "unavailable_without_spend_key" ||
    !isIndex(status["scanned"]) ||
    !isIndex(status["tracked"]) ||
    typeof status["incoming_total"] !== "bigint" ||
    status["incoming_total"] > maxTotal ||
    status["outgoing_total"] !== 0n
  ) {
    throw new Error(
      "Choose a sanitized TzEL view status. Wallet files and viewing keys are private."
    );
  }

  const { scanned, tracked, incoming_total: incomingTotalMutez } = status;
  const rawNotes = status["notes"] === undefined ? [] : status["notes"];
  if (!Array.isArray(rawNotes) || rawNotes.length !== tracked) {
    throw new Error("TzEL view status reports an inconsistent note count.");
  }

  const seenNotes = new Set<string>();
  let noteTotal = 0n;
  const notes = (rawNotes as unknown[]).map(note => {
    if (
      !isRecord(note) ||
      Object.keys(note).some(key => !noteFields.has(key)) ||
      !isIndex(note["index"]) ||
      note["index"] >= scanned ||
      !isIndex(note["addr_index"]) ||
      note["addr_index"] > 0xffff_ffff ||
      typeof note["cm"] !== "string" ||
      !/^[0-9a-f]{64}$/.test(note["cm"]) ||
      typeof note["value"] !== "bigint" ||
      note["value"] > maxNoteValue ||
      typeof note["memo"] !== "string" ||
      !/^(?:[0-9a-f]{2})*$/.test(note["memo"])
    ) {
      throw new Error("TzEL view status contains an invalid note.");
    }
    const noteId = `${note["index"]}:${note["cm"]}`;
    if (seenNotes.has(noteId)) {
      throw new Error("TzEL view status repeats a note.");
    }
    seenNotes.add(noteId);
    noteTotal += note["value"];
    return {
      index: note["index"],
      addressIndex: note["addr_index"],
      commitment: note["cm"],
      valueMutez: note["value"],
    };
  });
  if (noteTotal !== incomingTotalMutez) {
    throw new Error("TzEL view status reports an inconsistent incoming total.");
  }
  return { scanned, notes, incomingTotalMutez, spendStatus: status["spend_status"] };
};

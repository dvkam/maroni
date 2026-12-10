import { describe, expect, it } from "vitest";

import { parseTzelViewStatus } from "./watchOnly";

// Published TzEL wallet bundle `watch show` output for a two-note test wallet.
const watchStatus = `{
  "mode": "view",
  "scanned": 56,
  "tracked": 2,
  "incoming_total": 18446744073709551617,
  "outgoing_total": 0,
  "spend_status": "unavailable_without_spend_key",
  "notes": [
    {
      "index": 23,
      "addr_index": 7,
      "cm": "0200000000000000000000000000000000000000000000000000000000000000",
      "value": 18446744073709551615,
      "memo": "74657374"
    },
    {
      "index": 49,
      "addr_index": 8,
      "cm": "0300000000000000000000000000000000000000000000000000000000000000",
      "value": 2,
      "memo": ""
    }
  ]
}`;

describe("parseTzelViewStatus", () => {
  it("preserves upstream amounts exactly and returns incoming notes without memos", () => {
    expect(parseTzelViewStatus(watchStatus)).toEqual({
      scanned: 56,
      notes: [
        {
          index: 23,
          addressIndex: 7,
          commitment: "0200000000000000000000000000000000000000000000000000000000000000",
          valueMutez: 18446744073709551615n,
        },
        {
          index: 49,
          addressIndex: 8,
          commitment: "0300000000000000000000000000000000000000000000000000000000000000",
          valueMutez: 2n,
        },
      ],
      incomingTotalMutez: 18446744073709551617n,
      spendStatus: "unavailable_without_spend_key",
    });
  });

  it("accepts a view wallet that has not received a note", () => {
    const empty = `{"mode":"view","scanned":102,"tracked":0,"incoming_total":0,
      "outgoing_total":0,"spend_status":"unavailable_without_spend_key"}`;
    expect(parseTzelViewStatus(empty)).toEqual({
      scanned: 102,
      notes: [],
      incomingTotalMutez: 0n,
      spendStatus: "unavailable_without_spend_key",
    });
  });

  it("rejects private watch material and detection-only status", () => {
    const rawWatchWallet = watchStatus.replace(
      '"mode": "view",',
      '"mode": "view", "incoming_seed": "private",'
    );
    expect(() => parseTzelViewStatus(rawWatchWallet)).toThrow("sanitized TzEL view status");
    const candidates = watchStatus.replace('"mode": "view"', '"mode": "detect"');
    expect(() => parseTzelViewStatus(candidates)).toThrow("sanitized TzEL view status");
  });

  it("rejects an inconsistent note count or incoming total", () => {
    const wrongCount = watchStatus.replace('"tracked": 2', '"tracked": 1');
    expect(() => parseTzelViewStatus(wrongCount)).toThrow("inconsistent note count");
    const wrongTotal = watchStatus.replace("18446744073709551617", "18446744073709551616");
    expect(() => parseTzelViewStatus(wrongTotal)).toThrow("inconsistent incoming total");
  });

  it("rejects a future note index or a repeated index and commitment pair", () => {
    const future = watchStatus.replace('"index": 49', '"index": 56');
    expect(() => parseTzelViewStatus(future)).toThrow("invalid note");
    const repeated = watchStatus
      .replace('"index": 49', '"index": 23')
      .replace('"cm": "03', '"cm": "02');
    expect(() => parseTzelViewStatus(repeated)).toThrow("repeats a note");
  });
});

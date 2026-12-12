import { SigningType } from "@maroni/utils";

import { type PayloadClassification, type SecurityFinding } from "./types";
import { isHex, readPackedString, readText } from "../payloadText";

// The first byte that marks what a baker signs: 11 a block, 12 a pre-attestation, 13 an
// attestation, and 01 and 02 for a block and an endorsement in older protocols. All of them are
// control characters, so they never begin readable text.
const CONSENSUS_PREFIXES = new Set(["01", "02", "11", "12", "13"]);

// "Tezos Signed Message: <site> <time> <site> would like you to sign in with <address>. <statement>"
const SIGN_IN_MESSAGE =
  /^Tezos Signed Message: (\S+) \S+ (\S+) would like you to sign in with ((?:tz[1-4]|KT1)[1-9A-HJ-NP-Za-km-z]{33})\.\s*(.*)$/s;

const classifyText = (text: string): PayloadClassification => {
  const [, site, repeatedSite, address, statement] = SIGN_IN_MESSAGE.exec(text) ?? [];
  if (site === undefined || site !== repeatedSite || address === undefined) {
    return { kind: "utf8_message", text };
  }
  return {
    kind: "siwt",
    domain: site,
    address,
    ...(statement === undefined || statement === "" ? {} : { statement }),
  };
};

/**
 * Says what a payload to sign is: a sign-in message, a readable message, or bytes whose
 * meaning the user cannot check.
 */
export const classifyPayload = (
  payload: string,
  signingType: SigningType
): { classification: PayloadClassification; findings: SecurityFinding[] } => {
  const hex = payload.startsWith("0x") ? payload.slice(2) : payload;
  const opaque: PayloadClassification = {
    kind: "opaque_hex",
    byteLength: Math.floor(hex.length / 2),
  };

  // 03 is what marks bytes as an operation. Signing them is authorising that operation,
  // without any of the checks an operation request gets.
  if (signingType === SigningType.OPERATION || hex.startsWith("03")) {
    return {
      classification: opaque,
      findings: [
        {
          code: "RAW_OPERATION_SIGN_PAYLOAD",
          severity: "critical",
          title: "This is an operation, not a message",
          detail:
            "The data to sign is a ready-made operation. Your signature would authorise it, and this app cannot show you what it does.",
        },
      ],
    };
  }

  if (isHex(hex)) {
    const text = hex.startsWith("05") ? readPackedString(hex) : readText(hex);
    if (text !== undefined) {
      return { classification: classifyText(text), findings: [] };
    }
    if (CONSENSUS_PREFIXES.has(hex.slice(0, 2))) {
      return {
        classification: opaque,
        findings: [
          {
            code: "RAW_OPERATION_SIGN_PAYLOAD",
            severity: "critical",
            title: "This is a baker's block or attestation, not a message",
            detail:
              "The data to sign is what a baker signs to take part in consensus. No app needs it signed as a message. If your key is a baker's key, a signature on it can get the baker's deposit taken away (slashed). Do not sign it.",
          },
        ],
      };
    }
    if (hex.startsWith("05")) {
      return {
        classification: opaque,
        findings: [
          {
            code: "PACKED_MICHELINE_PAYLOAD",
            severity: "warn",
            title: "The data to sign is not a readable message",
            detail:
              "It is structured data meant for a smart contract. A contract that accepts your signature could act on it, so sign only if you know what this app uses it for.",
          },
        ],
      };
    }
  }

  return {
    classification: opaque,
    findings: [
      {
        code: "OPAQUE_HEX_PAYLOAD",
        severity: "warn",
        title: "The data to sign is not a readable message",
        detail:
          "It is binary data that this app cannot interpret. Sign only if you know what this app uses it for.",
      },
    ],
  };
};

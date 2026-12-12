import { BeaconMessageType, SigningType } from "@ecadlabs/beacon-wallet";
import { useCurrentAccount } from "@maroni/state";

import { SignPayloadRequestModal } from "../../../src/utils/beacon/SignPayloadRequestModal";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// Packs a text as a Micheline string, the way a dApp sends a message: 05, 01, a four-byte
// length, the text.
const packedString = (text: string) => {
  const hex = Array.from(new TextEncoder().encode(text), byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  return `0501${(hex.length / 2).toString(16).padStart(8, "0")}${hex}`;
};

const MESSAGE = packedString(
  "Tezos Signed Message: mydapp.com 2026-12-11T10:00:00Z Welcome back! Sign to see your collection."
);
// A message beyond ASCII, which reads as text as much as any other.
const UTF8_MESSAGE = packedString("Send 10 € to Café Ŝtelo");
// Packed data that is not a readable message.
const PACKED_DATA = "050001";
// An operation's bytes offered as a message.
const OPERATION = `03${"ab".repeat(40)}`;
// The bytes of a batch of operations, far more than the payload box shows at once.
const LONG_OPERATION = `03${"ab".repeat(1500)}`;

// A Beacon request from the selected account. Beacon vouches for no site, so the desktop app
// has no state with a verified site.
const SignPayload = ({ payload, signingType }: { payload: string; signingType: SigningType }) => {
  const account = useCurrentAccount();
  if (account === undefined) {
    return null;
  }
  return (
    <SignPayloadRequestModal
      request={{
        payload,
        signingType,
        senderId: "gallery-sender",
        type: BeaconMessageType.SignPayloadRequest,
        version: "2",
        sourceAddress: account.address.pkh,
        id: "gallery-request",
        appMetadata: { name: "Objkt", senderId: "gallery-sender" },
      }}
    />
  );
};

const state = (texts: string[], payload: string, signingType: SigningType) => ({
  texts,
  setup: addFixtureWallet,
  render: () => <SignPayload payload={payload} signingType={signingType} />,
});

export default defineEntry({
  opens: "modal",
  cataloged: true,
  states: {
    clear: state(
      ["Sign Payload Request", "Objkt asks you to sign this payload.", "No problems found"],
      MESSAGE,
      SigningType.MICHELINE
    ),
    "clear-utf8": state(
      ["Send 10 € to Café Ŝtelo", "No problems found"],
      UTF8_MESSAGE,
      SigningType.MICHELINE
    ),
    warned: state(
      ["Check this before you sign", "Caution: The data to sign is not a readable message"],
      PACKED_DATA,
      SigningType.MICHELINE
    ),
    gated: state(
      [
        "Signing this is not recommended",
        "I verified the risk and want to sign",
        "This is not readable text. It is shown as hexadecimal.",
      ],
      OPERATION,
      SigningType.OPERATION
    ),
    "gated-long": state(
      ["Signing this is not recommended", "Scroll the box to read the whole payload."],
      LONG_OPERATION,
      SigningType.OPERATION
    ),
  },
});

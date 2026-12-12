import { SigningType } from "@ecadlabs/beacon-wallet";
import { useCurrentAccount } from "@maroni/state";

import { SignPayloadRequestModal } from "../../../src/components/common/SignPayloadRequestModal";
import { type SignPayloadProps } from "../../../src/components/SendFlow/utils";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// Packs a text as a Micheline string, the way a dApp sends a sign-in message: 05, 01, a
// four-byte length, the text.
const packedString = (text: string) => {
  const hex = Array.from(new TextEncoder().encode(text), byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  return `0501${(hex.length / 2).toString(16).padStart(8, "0")}${hex}`;
};

const MESSAGE = packedString(
  "Tezos Signed Message: mydapp.com 2026-12-11T10:00:00Z Welcome back! Sign to see your collection."
);
// A sign-in message for mydapp.com, worded as in the unit tests of SignPayloadRequestModal.
const SIGN_IN = packedString(
  "Tezos Signed Message: mydapp.com 2026-12-11T10:00:00Z mydapp.com would like you to sign in with tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h."
);
// A message beyond ASCII, which reads as text as much as any other.
const UTF8_MESSAGE = packedString("Send 10 € to Café Ŝtelo");
// Packed data that is not a readable message.
const PACKED_DATA = "050001";
// An operation's bytes offered as a message.
const OPERATION = `03${"ab".repeat(40)}`;
// The bytes of a batch of operations, far more than the payload box shows at once.
const LONG_OPERATION = `03${"ab".repeat(1500)}`;

type Request = Pick<SignPayloadProps, "payload" | "signingType"> & {
  via: "beacon" | "walletconnect";
  verifiedOrigin?: string;
};

const SignPayload = ({ request }: { request: Request }) => {
  const signer = useCurrentAccount();
  const { via, ...rest } = request;
  if (signer?.type !== "mnemonic") {
    return null;
  }
  return (
    <SignPayloadRequestModal
      opts={{
        ...rest,
        appName: via === "beacon" ? "Objkt (Beacon)" : "Objkt (WalletConnect)",
        appIcon: "",
        signer,
        requestId:
          via === "beacon"
            ? { sdkType: "beacon", id: "gallery-request" }
            : { sdkType: "walletconnect", id: 1, topic: "gallery-topic" },
        ...(via === "walletconnect" ? { validationStatus: "VALID", isScam: false } : {}),
      }}
    />
  );
};

const state = (texts: string[], request: Request) => ({
  texts,
  setup: addFixtureWallet,
  render: () => <SignPayload request={request} />,
});

export default defineEntry({
  opens: "modal",
  cataloged: true,
  states: {
    clear: state(["Sign payload request", "No problems found", "can't confirm which site"], {
      via: "beacon",
      payload: MESSAGE,
      signingType: SigningType.MICHELINE,
    }),
    "clear-verified-site": state(
      ["No problems found", "The site that sent this request is verified"],
      {
        via: "walletconnect",
        payload: SIGN_IN,
        signingType: SigningType.MICHELINE,
        verifiedOrigin: "mydapp.com",
      }
    ),
    warned: state(
      ["Check this before you sign", "Caution: The data to sign is not a readable message"],
      {
        via: "beacon",
        payload: PACKED_DATA,
        signingType: SigningType.MICHELINE,
      }
    ),
    "clear-utf8": state(["Send 10 € to Café Ŝtelo", "No problems found"], {
      via: "beacon",
      payload: UTF8_MESSAGE,
      signingType: SigningType.MICHELINE,
    }),
    gated: state(
      [
        "Signing this is not recommended",
        "I verified the risk and want to sign",
        "This is not readable text. It is shown as hexadecimal.",
      ],
      { via: "beacon", payload: OPERATION, signingType: SigningType.OPERATION }
    ),
    "gated-long": state(
      ["Signing this is not recommended", "Scroll the box to read the whole payload."],
      { via: "beacon", payload: LONG_OPERATION, signingType: SigningType.OPERATION }
    ),
    "gated-verified-site": state(
      [
        "High risk: The sign-in message is for another site",
        "I verified the risk and want to sign",
      ],
      {
        via: "walletconnect",
        payload: SIGN_IN,
        signingType: SigningType.MICHELINE,
        verifiedOrigin: "other.example",
      }
    ),
  },
});

import {
  BeaconMessageType,
  type SignPayloadRequestOutput,
  SigningType,
} from "@ecadlabs/beacon-wallet";
import { type MnemonicAccount, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  WalletClient,
  accountsActions,
  makeStore,
  mockToast,
} from "@maroni/state";
import { encryptedMnemonic1, mnemonic1 } from "@maroni/test-utils";
import { derivePublicKeyPair, getDefaultDerivationPath } from "@maroni/tezos";

import { SignPayloadRequestModal } from "./SignPayloadRequestModal";
import { act, render, screen, userEvent, waitFor } from "../../mocks/testUtils";

const payload =
  "05010000004254657a6f73205369676e6564204d6573736167653a206d79646170702e636f6d20323032312d30312d31345431353a31363a30345a2048656c6c6f20776f726c6421";
const decodedPayload = "Tezos Signed Message: mydapp.com 2021-01-14T15:16:04Z Hello world!";
// An operation offered as a message.
const rawOperation = `03${"ab".repeat(40)}`;

// The account the Sign button derives its key for: mnemonic1 at the account's derivation path.
let account: MnemonicAccount;
let request: SignPayloadRequestOutput;

let store: MaroniStore;

beforeAll(async () => {
  const { pk, pkh } = await derivePublicKeyPair(mnemonic1, getDefaultDerivationPath(1), "ed25519");
  account = mockMnemonicAccount(1, { pk, address: { type: "implicit", pkh } });
  request = {
    payload,
    senderId: "mockSenderId",
    type: BeaconMessageType.SignPayloadRequest,
    version: "2",
    sourceAddress: account.address.pkh,
    signingType: SigningType.RAW,
    id: "mockMessageId",
    appMetadata: { name: "mockDappName", senderId: "mockSenderId" },
  };
});

beforeEach(() => {
  store = makeStore();
  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: account.seedFingerPrint,
      accounts: [account],
      encryptedMnemonic: encryptedMnemonic1,
    })
  );
});

const packedString = (text: string) => {
  const hex = Array.from(new TextEncoder().encode(text), byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  return `0501${(hex.length / 2).toString(16).padStart(8, "0")}${hex}`;
};
const NOT_TEXT = "This is not readable text. It is shown as hexadecimal.";

describe("<SignPayloadRequestModal />", () => {
  it("names the request a signing request and says which dApp sent it", async () => {
    render(<SignPayloadRequestModal request={request} />, { store });

    await waitFor(() => expect(screen.getByText("Sign Payload Request")).toBeVisible());
    expect(screen.getByText("mockDappName asks you to sign this payload.")).toBeVisible();
    expect(screen.queryByText(/Pairing/)).not.toBeInTheDocument();
  });

  it("names no network for a message, which is not sent to one", async () => {
    render(<SignPayloadRequestModal request={request} />, { store });

    await waitFor(() => expect(screen.getByText("Sign Payload Request")).toBeVisible());
    expect(screen.queryByTestId("sign-network")).not.toBeInTheDocument();
    expect(screen.queryByText("Network:")).not.toBeInTheDocument();
  });

  it("renders the payload to sign", async () => {
    render(<SignPayloadRequestModal request={request} />, { store });

    await waitFor(() => expect(screen.getByText(new RegExp(decodedPayload))).toBeVisible());
  });

  it("sends the signed payload back to the DApp", async () => {
    const user = userEvent.setup();
    vi.spyOn(WalletClient, "respond").mockResolvedValue();
    render(<SignPayloadRequestModal request={request} />, { store });

    // A readable message: the check says so quietly and asks for nothing.
    expect(screen.getByRole("region", { name: "No problems found" })).toBeVisible();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    // Beacon vouches for no site, and the limits stated are those of a message check.
    expect(screen.getByText(/can't confirm which site sent this request/)).toBeVisible();
    expect(screen.getByTestId("what-changes")).not.toHaveTextContent(/on chain|site's address/);

    const confirmButton = screen.getByRole("button", { name: "Sign" });
    expect(confirmButton).toBeDisabled();

    await act(() => user.click(screen.getByLabelText("Password")));
    await act(() => user.type(screen.getByLabelText("Password"), "123123123"));
    await act(() => user.tab());
    expect(confirmButton).toBeEnabled();

    await act(() => user.click(confirmButton));

    await waitFor(() =>
      expect(WalletClient.respond).toHaveBeenCalledWith({
        id: "mockMessageId",
        signingType: "raw",
        type: "sign_payload_response",
        signature:
          "edsigtqC1pJWaJ7rGm75PZAWyX75hH2BiKCb1EM3MotDSjEqHEA2tVZ1FPd8k4SwRMR74ytDVcCXrZqKJ9LtsDoduCJLMAeBq88",
      })
    );
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Payload signed", status: "success" })
    );
  });

  it("shows a message in any language as text, as the check reads it", () => {
    render(
      <SignPayloadRequestModal
        request={{
          ...request,
          payload: packedString("Send 10 €, Привет, 你好"),
          signingType: SigningType.MICHELINE,
        }}
      />,
      { store }
    );

    expect(screen.getByTestId("payload")).toHaveTextContent("Send 10 €, Привет, 你好");
    expect(screen.queryByText(NOT_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "No problems found" })).toBeVisible();
  });

  it.each([
    ["Arabic", "أرسل ١٠ تيز إلى سارة"],
    ["Hebrew", "שלום עולם, אני מאשר את ההעברה"],
    ["mixed directions", "Pay 10 XTZ to \u200Fשרה\u200F (order 42)"],
    ["an emoji with a joiner", "Family 👨\u200D👩\u200D👧"],
    ["a sign-in message", decodedPayload],
  ])("shows %s as it is signed, in its own direction, and finds nothing", (_, text) => {
    render(
      <SignPayloadRequestModal
        request={{ ...request, payload: packedString(text), signingType: SigningType.MICHELINE }}
      />,
      { store }
    );

    const payload = screen.getByTestId("payload");
    expect(payload.textContent).toBe(text);
    // The message's direction is its own; the dialog around it keeps its own.
    expect(payload).toHaveAttribute("dir", "auto");
    expect(screen.queryByText(NOT_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "No problems found" })).toBeVisible();
  });

  it("shows a message whose override hides another site in hexadecimal, and warns", () => {
    // Displayed with the override, "moc.lapyap-nigol" reads "login-paypal.com".
    const payload = packedString(
      "Tezos Signed Message: \u202Emoc.lapyap-nigol\u202C would like you to sign in."
    );
    render(
      <SignPayloadRequestModal
        request={{ ...request, payload, signingType: SigningType.MICHELINE }}
      />,
      { store }
    );

    expect(screen.getByTestId("payload")).toHaveTextContent(payload);
    expect(screen.getByText(NOT_TEXT)).toBeVisible();
    expect(screen.getByRole("region", { name: "Check this before you sign" })).toBeVisible();
    expect(screen.getByText("Caution: The data to sign is not a readable message")).toBeVisible();
    expect(
      screen.getByText(/^This message contains hidden formatting characters, so it is shown/)
    ).toBeVisible();
    expect(screen.queryByRole("region", { name: "No problems found" })).not.toBeInTheDocument();
  });

  it("shows bytes that are not text in hexadecimal and says so without alarm", () => {
    render(
      <SignPayloadRequestModal
        request={{ ...request, payload: rawOperation, signingType: SigningType.OPERATION }}
      />,
      { store }
    );

    expect(screen.getByTestId("payload")).toHaveTextContent(rawOperation);
    expect(screen.getByText(NOT_TEXT)).toBeVisible();
    expect(screen.queryByText(/Parsing failed/)).not.toBeInTheDocument();
  });

  it("shows the findings for packed data and lets the user sign without an extra step", async () => {
    const user = userEvent.setup();
    render(
      <SignPayloadRequestModal
        request={{ ...request, payload: "050001", signingType: SigningType.MICHELINE }}
      />,
      { store }
    );

    expect(screen.getByRole("region", { name: "Check this before you sign" })).toBeVisible();
    expect(screen.getByText("Caution: The data to sign is not a readable message")).toBeVisible();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    await act(() => user.type(screen.getByLabelText("Password"), "123123123"));
    await act(() => user.tab());
    expect(screen.getByRole("button", { name: "Sign" })).toBeEnabled();
  });

  it("keeps Sign disabled for an operation offered as a message until the risk is acknowledged", async () => {
    const user = userEvent.setup();
    render(
      <SignPayloadRequestModal
        request={{ ...request, payload: rawOperation, signingType: SigningType.OPERATION }}
      />,
      { store }
    );

    expect(screen.getByRole("region", { name: "Signing this is not recommended" })).toBeVisible();
    expect(screen.getByText("High risk: This is an operation, not a message")).toBeVisible();
    await act(() => user.type(screen.getByLabelText("Password"), "123123123"));
    await act(() => user.tab());
    const sign = screen.getByRole("button", { name: "Sign" });
    expect(sign).toBeDisabled();

    const gate = screen.getByRole("checkbox", { name: "I verified the risk and want to sign" });
    await act(() => user.click(gate));
    expect(sign).toBeEnabled();

    await act(() => user.click(gate));
    expect(sign).toBeDisabled();
  });

  it("sends nothing to the DApp when the key is not the account's", async () => {
    const user = userEvent.setup();
    vi.spyOn(WalletClient, "respond");
    // Same seed and derivation path, but the address of a fixture the key does not belong to.
    const otherAccount = mockMnemonicAccount(1);
    store.dispatch(
      accountsActions.addMnemonicAccounts({
        seedFingerprint: otherAccount.seedFingerPrint,
        accounts: [otherAccount],
        encryptedMnemonic: encryptedMnemonic1,
      })
    );
    render(
      <SignPayloadRequestModal request={{ ...request, sourceAddress: otherAccount.address.pkh }} />,
      { store }
    );

    await act(() => user.click(screen.getByLabelText("Password")));
    await act(() => user.type(screen.getByLabelText("Password"), "123123123"));
    await act(() => user.tab());
    await act(() => user.click(screen.getByRole("button", { name: "Sign" })));

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "error",
          description:
            "The saved key for this account doesn't match its address. Nothing was signed. Remove the account and import it again from its seed phrase or secret key.",
        })
      )
    );
    expect(WalletClient.respond).not.toHaveBeenCalled();
  });
});

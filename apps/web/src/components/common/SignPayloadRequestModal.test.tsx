import { SigningType } from "@ecadlabs/beacon-wallet";
import { type MnemonicAccount, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  WalletClient,
  accountsActions,
  makeStore,
  mockToast,
  useValidateWcRequest,
  walletKit,
} from "@maroni/state";
import { encryptedMnemonic1, mnemonic1 } from "@maroni/test-utils";
import { derivePublicKeyPair, getDefaultDerivationPath } from "@maroni/tezos";
import { type JsonRpcResult } from "@walletconnect/jsonrpc-utils";

import { SignPayloadRequestModal } from "./SignPayloadRequestModal";
import { act, renderInModal, screen, userEvent, waitFor } from "../../testUtils";
import { type SignPayloadProps } from "../SendFlow/utils";

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useValidateWcRequest: vi.fn(),
  walletKit: {
    core: {},
    metadata: {
      name: "AppMenu test",
      description: "Umami Wallet with WalletConnect",
      url: "https://umamiwallet.com",
      icons: ["https://umamiwallet.com/assets/favicon-32-45gq0g6M.png"],
    },
    respondSessionRequest: vi.fn(),
  },
  createWalletKit: vi.fn(),
}));

const payload =
  "05010000004254657a6f73205369676e6564204d6573736167653a206d79646170702e636f6d20323032312d30312d31345431353a31363a30345a2048656c6c6f20776f726c6421";
const decodedPayload = "Tezos Signed Message: mydapp.com 2021-01-14T15:16:04Z Hello world!";
// An operation offered as a message.
const rawOperation = `03${"ab".repeat(40)}`;
// A sign-in message for mydapp.com, packed as a Micheline string: 05, 01, a four-byte length, the text.
const signInText =
  "Tezos Signed Message: mydapp.com 2021-01-14T15:16:04Z mydapp.com would like you to sign in with tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h.";
const packedString = (text: string) => {
  const hex = Array.from(new TextEncoder().encode(text), byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  return `0501${(hex.length / 2).toString(16).padStart(8, "0")}${hex}`;
};
const signInToMyDapp = packedString(signInText);
const NOT_TEXT = "This is not readable text. It is shown as hexadecimal.";

// The account the Sign button derives its key for: mnemonic1 at the account's derivation path.
let account: MnemonicAccount;
let beaconOpts: SignPayloadProps;
let wcOpts: SignPayloadProps;

let store: MaroniStore;

beforeAll(async () => {
  const { pk, pkh } = await derivePublicKeyPair(mnemonic1, getDefaultDerivationPath(1), "ed25519");
  account = mockMnemonicAccount(1, { pk, address: { type: "implicit", pkh } });
  beaconOpts = {
    appName: "mockBeaconDappName",
    appIcon: "",
    payload,
    signer: account,
    signingType: SigningType.RAW,
    requestId: { sdkType: "beacon", id: "mockMessageId" },
  };
  wcOpts = {
    appName: "mockWalletConnectDappName",
    appIcon: "",
    payload,
    signer: account,
    signingType: SigningType.RAW,
    requestId: { sdkType: "walletconnect", id: 123, topic: "mockTopic" },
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

describe("<SignPayloadRequestModal />", () => {
  it("renders the dapp name", async () => {
    await renderInModal(<SignPayloadRequestModal opts={beaconOpts} />, store);

    await waitFor(() =>
      expect(screen.getByTestId("sign-page-header")).toHaveTextContent("Sign payload request")
    );
  });

  it("renders the payload to sign", async () => {
    await renderInModal(<SignPayloadRequestModal opts={beaconOpts} />, store);

    await waitFor(() => expect(screen.getByText(new RegExp(decodedPayload))).toBeVisible());
  });

  it("Beacon sends the signed payload back to the DApp", async () => {
    const user = userEvent.setup();
    vi.spyOn(WalletClient, "respond").mockResolvedValue();
    await renderInModal(<SignPayloadRequestModal opts={beaconOpts} />, store);

    // A readable message: the check says so quietly and asks for nothing.
    expect(screen.getByRole("region", { name: "No problems found" })).toBeVisible();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    await act(() => user.click(screen.getByLabelText("Password")));
    await act(() => user.type(screen.getByLabelText("Password"), "123123123"));
    const confirmButton = screen.getByRole("button", { name: "Sign" });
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

  it("shows a message in any language as text, as the check reads it", async () => {
    const opts = {
      ...beaconOpts,
      payload: packedString("Send 10 €, Привет, 你好"),
      signingType: SigningType.MICHELINE,
    };
    await renderInModal(<SignPayloadRequestModal opts={opts} />, store);

    expect(screen.getByTestId("payload")).toHaveTextContent("Send 10 €, Привет, 你好");
    expect(screen.queryByText(NOT_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "No problems found" })).toBeVisible();
  });

  it.each([
    ["Arabic", "أرسل ١٠ تيز إلى سارة"],
    ["Hebrew", "שלום עולם, אני מאשר את ההעברה"],
    ["mixed directions", "Pay 10 XTZ to \u200Fשרה\u200F (order 42)"],
    ["an emoji with a joiner", "Family 👨\u200D👩\u200D👧"],
    ["a sign-in message", signInText],
  ])("shows %s as it is signed, in its own direction, and finds nothing", async (_, text) => {
    const opts = { ...beaconOpts, payload: packedString(text), signingType: SigningType.MICHELINE };
    await renderInModal(<SignPayloadRequestModal opts={opts} />, store);

    const payload = screen.getByTestId("payload");
    expect(payload.textContent).toBe(text);
    // The message's direction is its own; the dialog around it keeps its own.
    expect(payload).toHaveAttribute("dir", "auto");
    expect(screen.queryByText(NOT_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "No problems found" })).toBeVisible();
  });

  it("shows a message whose override hides another site in hexadecimal, and warns", async () => {
    // Displayed with the override, "moc.lapyap-nigol" reads "login-paypal.com".
    const payload = packedString(
      "Tezos Signed Message: \u202Emoc.lapyap-nigol\u202C would like you to sign in."
    );
    const opts = { ...beaconOpts, payload, signingType: SigningType.MICHELINE };
    await renderInModal(<SignPayloadRequestModal opts={opts} />, store);

    expect(screen.getByTestId("payload")).toHaveTextContent(payload);
    expect(screen.getByText(NOT_TEXT)).toBeVisible();
    expect(screen.getByRole("region", { name: "Check this before you sign" })).toBeVisible();
    expect(screen.getByText("Caution: The data to sign is not a readable message")).toBeVisible();
    expect(
      screen.getByText(/^This message contains hidden formatting characters, so it is shown/)
    ).toBeVisible();
    expect(screen.queryByRole("region", { name: "No problems found" })).not.toBeInTheDocument();
  });

  it("shows bytes that are not text in hexadecimal and says so without alarm", async () => {
    const opts = { ...beaconOpts, payload: rawOperation, signingType: SigningType.OPERATION };
    await renderInModal(<SignPayloadRequestModal opts={opts} />, store);

    expect(screen.getByTestId("payload")).toHaveTextContent(rawOperation);
    expect(screen.getByText(NOT_TEXT)).toBeVisible();
    expect(screen.queryByText(/Parsing failed/)).not.toBeInTheDocument();
  });

  it("WalletConnect sends the signed payload back to the DApp", async () => {
    const user = userEvent.setup();
    vi.mocked(useValidateWcRequest).mockImplementation(() => () => true);
    vi.spyOn(walletKit, "respondSessionRequest");
    await renderInModal(<SignPayloadRequestModal opts={wcOpts} />, store);

    await waitFor(() =>
      expect(screen.getByTestId("sign-page-header")).toHaveTextContent("Sign payload request")
    );
    await waitFor(() => expect(screen.getByText(new RegExp(decodedPayload))).toBeVisible());

    expect(screen.getByTestId("verifyinfobox")).toBeVisible();
    expect(screen.getByText("This domain is unknown. Cannot verify it.")).toBeInTheDocument();

    await act(() => user.click(screen.getByLabelText("Password")));
    await act(() => user.type(screen.getByLabelText("Password"), "123123123"));
    const confirmButton = screen.getByRole("button", { name: "Sign" });
    expect(confirmButton).toBeEnabled();

    await act(() => user.click(confirmButton));

    const response: JsonRpcResult = {
      id: 123,
      jsonrpc: "2.0",
      result: {
        signature:
          "edsigtqC1pJWaJ7rGm75PZAWyX75hH2BiKCb1EM3MotDSjEqHEA2tVZ1FPd8k4SwRMR74ytDVcCXrZqKJ9LtsDoduCJLMAeBq88",
      },
    } as unknown as JsonRpcResult;
    await waitFor(() =>
      expect(walletKit.respondSessionRequest).toHaveBeenCalledWith({ topic: "mockTopic", response })
    );
  });

  it("sends nothing to the DApp when the key is not the account's", async () => {
    const user = userEvent.setup();
    vi.spyOn(WalletClient, "respond");
    // Same seed and derivation path, but the address of a fixture the key does not belong to.
    const opts = { ...beaconOpts, signer: mockMnemonicAccount(1) };
    await renderInModal(<SignPayloadRequestModal opts={opts} />, store);

    await act(() => user.click(screen.getByLabelText("Password")));
    await act(() => user.type(screen.getByLabelText("Password"), "123123123"));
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

  it("shows the findings for packed data and lets the user sign without an extra step", async () => {
    const user = userEvent.setup();
    const opts = { ...beaconOpts, payload: "050001", signingType: SigningType.MICHELINE };
    await renderInModal(<SignPayloadRequestModal opts={opts} />, store);

    expect(screen.getByRole("region", { name: "Check this before you sign" })).toBeVisible();
    expect(screen.getByText("Caution: The data to sign is not a readable message")).toBeVisible();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    await act(() => user.type(screen.getByLabelText("Password"), "123123123"));
    expect(screen.getByRole("button", { name: "Sign" })).toBeEnabled();
  });

  it("keeps Sign disabled for an operation offered as a message until the risk is acknowledged", async () => {
    const user = userEvent.setup();
    const opts = { ...beaconOpts, payload: rawOperation, signingType: SigningType.OPERATION };
    await renderInModal(<SignPayloadRequestModal opts={opts} />, store);

    expect(screen.getByRole("region", { name: "Signing this is not recommended" })).toBeVisible();
    await act(() => user.type(screen.getByLabelText("Password"), "123123123"));
    const sign = screen.getByRole("button", { name: "Sign" });
    expect(sign).toBeDisabled();

    const gate = screen.getByRole("checkbox", { name: "I verified the risk and want to sign" });
    await act(() => user.click(gate));
    expect(sign).toBeEnabled();

    await act(() => user.click(gate));
    expect(sign).toBeDisabled();
  });

  it("checks a WalletConnect sign-in message against the site WalletConnect verified", async () => {
    const opts = {
      ...wcOpts,
      payload: signInToMyDapp,
      signingType: SigningType.MICHELINE,
      verifiedOrigin: "other.example",
    };
    await renderInModal(<SignPayloadRequestModal opts={opts} />, store);

    expect(screen.getByText("High risk: The sign-in message is for another site")).toBeVisible();
    expect(
      screen.getByRole("checkbox", { name: "I verified the risk and want to sign" })
    ).toBeVisible();
    expect(screen.getByText(/The site that sent this request is verified/)).toBeVisible();
    expect(screen.getByTestId("what-changes")).not.toHaveTextContent(/on chain|site's address/);
  });

  it("says that a Beacon request names no site it could check a sign-in message against", async () => {
    const opts = { ...beaconOpts, payload: signInToMyDapp, signingType: SigningType.MICHELINE };
    await renderInModal(<SignPayloadRequestModal opts={opts} />, store);

    expect(screen.getByRole("region", { name: "No problems found" })).toBeVisible();
    expect(screen.getByText(/can't confirm which site sent this request/)).toBeVisible();
    expect(screen.getByTestId("what-changes")).not.toHaveTextContent(/on chain|site's address/);
  });

  it("Verify info box is visible for default", async () => {
    await renderInModal(<SignPayloadRequestModal opts={wcOpts} />, store);

    await waitFor(() => {
      expect(screen.getByText("This domain is unknown. Cannot verify it.")).toBeInTheDocument();
    });
  });

  it("Verify info box is visible for UNKNOWN", async () => {
    await renderInModal(
      <SignPayloadRequestModal opts={{ ...wcOpts, isScam: false, validationStatus: "UNKNOWN" }} />,
      store
    );

    await waitFor(() => {
      expect(screen.getByText("This domain is unknown. Cannot verify it.")).toBeInTheDocument();
    });
  });

  it("Verify info box is visible for INVALID", async () => {
    await renderInModal(
      <SignPayloadRequestModal opts={{ ...wcOpts, isScam: false, validationStatus: "INVALID" }} />,
      store
    );

    await waitFor(() => {
      expect(screen.getByText("This domain is invalid.")).toBeInTheDocument();
    });
  });

  it("Verify info box is visible for VALID", async () => {
    await renderInModal(
      <SignPayloadRequestModal opts={{ ...wcOpts, isScam: false, validationStatus: "VALID" }} />,
      store
    );

    await waitFor(() => {
      expect(screen.getByText("This domain is verified.")).toBeInTheDocument();
    });
  });

  it("Verify info box is visible for SCAM", async () => {
    await renderInModal(
      <SignPayloadRequestModal opts={{ ...wcOpts, isScam: true, validationStatus: "UNKNOWN" }} />,
      store
    );

    await waitFor(() => {
      expect(
        screen.getByText("This domain is suspected to be a SCAM. Potential threat detected.")
      ).toBeInTheDocument();
    });
  });
});

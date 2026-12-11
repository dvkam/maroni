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
    vi.spyOn(WalletClient, "respond");
    await renderInModal(<SignPayloadRequestModal opts={beaconOpts} />, store);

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

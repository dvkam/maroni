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

describe("<SignPayloadRequestModal />", () => {
  it("renders the dapp name", async () => {
    render(<SignPayloadRequestModal request={request} />, { store });

    await waitFor(() =>
      expect(screen.getByText("mockDappName/dApp Pairing Request")).toBeVisible()
    );
  });

  it("names no network for a message, which is not sent to one", async () => {
    render(<SignPayloadRequestModal request={request} />, { store });

    await waitFor(() =>
      expect(screen.getByText("mockDappName/dApp Pairing Request")).toBeVisible()
    );
    expect(screen.queryByTestId("sign-network")).not.toBeInTheDocument();
    expect(screen.queryByText("Network:")).not.toBeInTheDocument();
  });

  it("renders the payload to sign", async () => {
    render(<SignPayloadRequestModal request={request} />, { store });

    await waitFor(() => expect(screen.getByText(new RegExp(decodedPayload))).toBeVisible());
  });

  it("sends the signed payload back to the DApp", async () => {
    const user = userEvent.setup();
    vi.spyOn(WalletClient, "respond");
    render(<SignPayloadRequestModal request={request} />, { store });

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

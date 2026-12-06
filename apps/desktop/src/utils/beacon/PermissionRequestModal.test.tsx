import { Modal } from "@chakra-ui/react";
import {
  BeaconMessageType,
  NetworkType,
  type PermissionRequestOutput,
  PermissionScope,
} from "@ecadlabs/beacon-wallet";
import { fireEvent } from "@testing-library/react";
import { DynamicModalContext, useDynamicModal } from "@umami/components";
import { mockMnemonicAccount } from "@umami/core";
import { type UmamiStore, WalletClient, addTestAccounts, makeStore } from "@umami/state";

import { PermissionRequestModal } from "./PermissionRequestModal";
import { act, render, screen, userEvent } from "../../mocks/testUtils";

const TestComponent = ({ request }: { request: PermissionRequestOutput }) => (
  <Modal isOpen={true} onClose={() => {}}>
    <PermissionRequestModal request={request} />
  </Modal>
);

const TestPermissionDisclosure = ({
  goBack,
  onClose,
}: {
  goBack: () => void;
  onClose: () => void;
}) => {
  const disclosure = useDynamicModal();
  return (
    <DynamicModalContext.Provider value={{ ...disclosure, goBack, onClose }}>
      <TestComponent request={request} />
    </DynamicModalContext.Provider>
  );
};

const SENDER_ID = "mockSenderId";
const DAPP_NAME = "mockDappName";
const MESSAGE_ID = "mockMessageId";
const SCOPES = [PermissionScope.SIGN];

const request: PermissionRequestOutput = {
  appMetadata: { name: DAPP_NAME, senderId: SENDER_ID },
  id: MESSAGE_ID,
  network: { type: NetworkType.MAINNET },
  scopes: SCOPES,
  senderId: SENDER_ID,
  type: BeaconMessageType.PermissionRequest,
  version: "2",
};

let store: UmamiStore;

beforeEach(() => {
  store = makeStore();
  addTestAccounts(store, [mockMnemonicAccount(1), mockMnemonicAccount(2), mockMnemonicAccount(3)]);
});

describe("<PermissionRequestModal />", () => {
  it("requires the account", async () => {
    render(<TestComponent request={request} />, { store });
    const grantButton = screen.getByRole("button", { name: "Allow" });

    expect(grantButton).toBeDisabled();

    fireEvent.blur(screen.getByLabelText("address"));

    await screen.findByText("Invalid address or contact name");
  });

  it("allows user to select account and grant permission", async () => {
    const user = userEvent.setup();
    const goBack = vi.fn();
    const onClose = vi.fn();

    vi.spyOn(WalletClient, "respond").mockResolvedValue();

    render(<TestPermissionDisclosure goBack={goBack} onClose={onClose} />, { store });

    // select account
    const account = mockMnemonicAccount(1);
    const input = screen.getByLabelText("address");
    await act(() => user.type(input, account.address.pkh));

    // grant permission
    const grantButton = screen.getByRole("button", { name: "Allow" });
    expect(grantButton).toBeEnabled();
    await act(() => user.click(grantButton));

    expect(WalletClient.respond).toHaveBeenCalledWith({
      id: MESSAGE_ID,
      network: { type: "mainnet" },
      publicKey: account.pk,
      scopes: SCOPES,
      type: "permission_response",
      walletType: "implicit",
    });
    expect(goBack).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("saves new connection to beaconSlice", async () => {
    const user = userEvent.setup();
    vi.spyOn(WalletClient, "respond").mockResolvedValue();

    render(<TestComponent request={request} />, { store });

    // select account
    const account = mockMnemonicAccount(1);
    const input = screen.getByLabelText("address");
    await act(() => user.type(input, account.address.pkh));

    // grant permission
    const grantButton = screen.getByRole("button", { name: "Allow" });
    expect(grantButton).toBeEnabled();
    await act(() => user.click(grantButton));

    expect(store.getState().beacon).toEqual({
      [SENDER_ID]: {
        accountPkh: mockMnemonicAccount(1).address.pkh,
        networkType: NetworkType.MAINNET,
      },
    });
  });
});

import { Modal } from "@maroni/components/ui";
import {
  BeaconMessageType,
  NetworkType,
  type PermissionRequestOutput,
  PermissionScope,
} from "@ecadlabs/beacon-wallet";
import { fireEvent } from "@testing-library/react";
import { DynamicModalContext, useDynamicModal } from "@maroni/components";
import { mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, WalletClient, addTestAccounts, makeStore } from "@maroni/state";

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
    <DynamicModalContext value={{ ...disclosure, goBack, onClose }}>
      <TestComponent request={request} />
    </DynamicModalContext>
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

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccounts(store, [mockMnemonicAccount(1), mockMnemonicAccount(2), mockMnemonicAccount(3)]);
});

describe("<PermissionRequestModal />", () => {
  it("sends suspicious dApp reports to the Maroni support address", () => {
    render(<TestComponent request={request} />, { store });

    expect(screen.getByRole("link", { name: "Report" })).toHaveAttribute(
      "href",
      "mailto:support@maroni.wtf"
    );
  });

  it.each([
    [[PermissionScope.SIGN], "mockDappName will be able to ask you to sign messages."],
    [
      [PermissionScope.OPERATION_REQUEST],
      "mockDappName will be able to ask you to approve operations.",
    ],
    [
      [PermissionScope.OPERATION_REQUEST, PermissionScope.SIGN],
      "mockDappName will be able to ask you to approve operations and sign messages.",
    ],
  ])("states what granting %j allows", (scopes, text) => {
    render(<TestComponent request={{ ...request, scopes }} />, { store });

    expect(screen.getByTestId("requested-scopes")).toHaveTextContent(text);
    expect(screen.queryByTestId("unsupported-scopes")).not.toBeInTheDocument();
  });

  it("names the scopes Maroni doesn't support", () => {
    render(
      <TestComponent
        request={{ ...request, scopes: [PermissionScope.SIGN, PermissionScope.THRESHOLD] }}
      />,
      { store }
    );

    expect(screen.getByTestId("unsupported-scopes")).toHaveTextContent(
      "It also asks for threshold, which Maroni doesn't support and won't act on."
    );
  });

  it("requires the account", async () => {
    render(<TestComponent request={request} />, { store });
    const grantButton = screen.getByRole("button", { name: "Allow" });

    expect(grantButton).toBeDisabled();

    fireEvent.blur(screen.getByLabelText("Select Account"));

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
    const input = screen.getByLabelText("Select Account");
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

  it.each([[PermissionScope.SIGN], [PermissionScope.OPERATION_REQUEST]])(
    "saves exact approved scopes %j to beaconSlice",
    async scope => {
      const scopes = [scope];
      const user = userEvent.setup();
      vi.spyOn(WalletClient, "respond").mockResolvedValue();

      render(<TestComponent request={{ ...request, scopes }} />, { store });

      // select account
      const account = mockMnemonicAccount(1);
      const input = screen.getByLabelText("Select Account");
      await act(() => user.type(input, account.address.pkh));

      // grant permission
      const grantButton = screen.getByRole("button", { name: "Allow" });
      expect(grantButton).toBeEnabled();
      await act(() => user.click(grantButton));

      expect(store.getState().beacon).toEqual({
        [SENDER_ID]: {
          accountPkh: mockMnemonicAccount(1).address.pkh,
          networkType: NetworkType.MAINNET,
          scopes,
        },
      });
    }
  );
});

import {
  BeaconMessageType,
  NetworkType,
  PermissionScope,
  type SignPayloadRequestOutput,
  SigningType,
} from "@ecadlabs/beacon-wallet";
import { mockImplicitAccount } from "@maroni/core";
import { type MaroniStore, WalletClient, addTestAccount, makeStore } from "@maroni/state";

import { reloadSignPayloadRequestModal } from "./LazySignPayloadRequestModal";
import { act, render, screen, userEvent } from "../../testUtils";
import { useHandleBeaconMessage } from "../beacon/useHandleBeaconMessage";

// Lets a test make the download of the signing dialog fail, the way a failed chunk request does.
const download = vi.hoisted(() => ({ fails: false }));
vi.mock("./SignPayloadRequestModal", async importOriginal => {
  const actual = await importOriginal<{ SignPayloadRequestModal: unknown }>();
  return {
    get SignPayloadRequestModal() {
      if (download.fails) {
        throw new TypeError("Failed to fetch dynamically imported module");
      }
      return actual.SignPayloadRequestModal;
    },
  };
});

vi.spyOn(WalletClient, "respond").mockResolvedValue(undefined);

const account = mockImplicitAccount(1);

// What the Beacon SDK records when the user connects the dApp: `account`, allowed to ask for
// signatures. Without it the handler declines the requests before any dialog opens.
vi.spyOn(WalletClient, "getPermissions").mockResolvedValue([
  {
    accountIdentifier: "mockAccountIdentifier",
    senderId: "mockSenderId",
    appMetadata: { name: "mockDappName", senderId: "mockSenderId" },
    website: "",
    address: account.address.pkh,
    network: { type: NetworkType.MAINNET },
    scopes: [PermissionScope.SIGN],
    connectedAt: 0,
  },
]);

const message = (id: string): SignPayloadRequestOutput => ({
  payload: "mockPayload",
  sourceAddress: account.address.pkh,
  appMetadata: { name: "mockDappName", senderId: "mockSenderId" },
  id,
  signingType: SigningType.RAW,
  senderId: "mockSenderId",
  type: BeaconMessageType.SignPayloadRequest,
  version: "2",
});

const RequestOpener = ({ id }: { id: string }) => {
  const handleMessage = useHandleBeaconMessage();
  return <button onClick={() => void handleMessage(message(id))}>Open request</button>;
};

let store: MaroniStore;

beforeEach(() => {
  reloadSignPayloadRequestModal();
  store = makeStore();
  addTestAccount(store, account);
});

afterEach(() => {
  download.fails = false;
});

describe("<LazySignPayloadRequestModal />", () => {
  it("shows a local error and aborts the request on close when the dialog cannot be downloaded", async () => {
    const user = userEvent.setup();
    download.fails = true;
    render(
      <>
        <p>Wallet app</p>
        <RequestOpener id="failedRequest" />
      </>,
      { store }
    );

    await act(() => user.click(screen.getByRole("button", { name: "Open request" })));

    expect(
      await screen.findByText(/The signing view could not be loaded/, undefined, { timeout: 5000 })
    ).toBeVisible();
    expect(screen.getByText("Wallet app")).toBeInTheDocument();

    await act(() => user.click(screen.getByRole("button", { name: "Close" })));

    expect(WalletClient.respond).toHaveBeenCalledWith({
      errorType: "ABORTED_ERROR",
      id: "failedRequest",
      type: "error",
    });
    expect(screen.queryByText(/The signing view could not be loaded/)).not.toBeInTheDocument();
    expect(screen.getByText("Wallet app")).toBeInTheDocument();
  });

  it("downloads the dialog again on Try again and uses it for later requests", async () => {
    const user = userEvent.setup();
    download.fails = true;
    render(<RequestOpener id="retriedRequest" />, { store });

    await act(() => user.click(screen.getByRole("button", { name: "Open request" })));
    expect(await screen.findByText(/The signing view could not be loaded/)).toBeVisible();

    download.fails = false;
    await act(() => user.click(screen.getByRole("button", { name: "Try again" })));

    expect(await screen.findByTestId("sign-page-header")).toHaveTextContent("Sign payload request");
    expect(screen.getByTestId("app-name")).toHaveTextContent("mockDappName");
    expect(WalletClient.respond).not.toHaveBeenCalled();

    // A later request mounts a new dialog, which must not fall back to the failed download.
    await act(() => user.click(screen.getByRole("button", { name: "Close" })));
    expect(screen.queryByTestId("sign-page-header")).not.toBeInTheDocument();

    await act(() => user.click(screen.getByRole("button", { name: "Open request" })));
    expect(await screen.findByTestId("sign-page-header")).toHaveTextContent("Sign payload request");
    expect(screen.queryByText(/The signing view could not be loaded/)).not.toBeInTheDocument();
  });

  it("retries downloading on the next request after closing a failed load without clicking Try again", async () => {
    const user = userEvent.setup();
    download.fails = true;
    render(<RequestOpener id="closedAfterFailure" />, { store });

    await act(() => user.click(screen.getByRole("button", { name: "Open request" })));
    expect(
      await screen.findByText(/The signing view could not be loaded/, undefined, { timeout: 5000 })
    ).toBeVisible();

    await act(() => user.click(screen.getByRole("button", { name: "Close" })));
    expect(screen.queryByText(/The signing view could not be loaded/)).not.toBeInTheDocument();

    download.fails = false;
    await act(() => user.click(screen.getByRole("button", { name: "Open request" })));

    expect(await screen.findByTestId("sign-page-header")).toHaveTextContent("Sign payload request");
    expect(screen.getByTestId("app-name")).toHaveTextContent("mockDappName");
  });
});

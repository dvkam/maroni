import {
  BeaconMessageType,
  NetworkType,
  type OperationRequestOutput,
} from "@ecadlabs/beacon-wallet";
import { TezosToolkit } from "@taquito/taquito";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";
import { executeOperations, mockContractOrigination, mockImplicitAccount } from "@maroni/core";
import { WalletClient, makeStore, networksActions, useGetSecretKey } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { GHOSTNET, MAINNET, makeToolkit, prettyTezAmount } from "@maroni/tezos";

import { OriginationOperationSignPage } from "./OriginationOperationSignPage";
import {
  act,
  dynamicModalContextMock,
  render,
  screen,
  userEvent,
  waitFor,
} from "../../../mocks/testUtils";
import { SuccessStep } from "../SuccessStep";

// oxlint-disable-next-line typescript/no-deprecated -- Keep coverage for legacy Ghostnet requests.
const legacyGhostnet = NetworkType.GHOSTNET;

const message = {
  id: "messageid",
  type: BeaconMessageType.OperationRequest,
  network: { type: legacyGhostnet },
  appMetadata: {},
} as OperationRequestOutput;
const operation = {
  type: "implicit" as const,
  sender: mockImplicitAccount(0),
  signer: mockImplicitAccount(0),
  operations: [mockContractOrigination(0)],
  network: GHOSTNET,
  estimates: [executeParams({ fee: 123 })],
};

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  executeOperations: vi.fn(),
}));

vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  makeToolkit: vi.fn(),
}));

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useGetSecretKey: vi.fn(),
}));

describe("<OriginationOperationSignPage />", () => {
  it("renders fee", async () => {
    render(<OriginationOperationSignPage message={message} operation={operation} />);

    await waitFor(() => expect(screen.getByText(prettyTezAmount(123))).toBeVisible());
  });

  it("names the network of the estimate as the user added it, not the selected one", () => {
    const store = makeStore();
    store.dispatch(networksActions.upsertNetwork(GHOSTNET));
    store.dispatch(networksActions.setCurrent(MAINNET));

    render(<OriginationOperationSignPage message={message} operation={operation} />, { store });

    expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*ghostnet$/);
    expect(screen.queryByText("Mainnet")).not.toBeInTheDocument();
  });

  it("passes correct payload to sign handler", async () => {
    const user = userEvent.setup();
    const testToolkit = new TezosToolkit("test-tezos-toolkit");

    vi.mocked(makeToolkit).mockImplementation(() => Promise.resolve(testToolkit));
    vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));
    vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);
    vi.spyOn(WalletClient, "respond").mockResolvedValue();

    // ghostnet is no longer a default network — simulate a user-added network
    // matching the dApp's requested network type
    const store = makeStore();
    store.dispatch(networksActions.upsertNetwork(GHOSTNET));

    render(<OriginationOperationSignPage message={message} operation={operation} />, { store });

    await act(() => user.type(screen.getByLabelText("Password"), "Password"));

    const signButton = screen.getByRole("button", {
      name: "Confirm Transaction",
    });
    await waitFor(() => expect(signButton).toBeEnabled());
    await act(() => user.click(signButton));

    expect(makeToolkit).toHaveBeenCalledWith({
      type: "mnemonic",
      secretKey: "secretKey",
      network: GHOSTNET,
      account: mockImplicitAccount(0),
    });
    expect(executeOperations).toHaveBeenCalledWith(operation, testToolkit);

    await waitFor(() =>
      expect(WalletClient.respond).toHaveBeenCalledWith({
        type: BeaconMessageType.OperationResponse,
        id: message.id,
        transactionHash: "ophash",
      })
    );
    expect(dynamicModalContextMock.openWith).toHaveBeenCalledWith(<SuccessStep hash="ophash" />);
  });
});

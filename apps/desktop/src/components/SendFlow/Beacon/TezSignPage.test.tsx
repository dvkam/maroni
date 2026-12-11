import {
  BeaconMessageType,
  NetworkType,
  type OperationRequestOutput,
} from "@ecadlabs/beacon-wallet";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";
import { executeOperations, mockImplicitAccount, mockTezOperation } from "@maroni/core";
import { WalletClient, makeStore, networksActions, useGetSecretKey } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { GHOSTNET, MAINNET, makeToolkit } from "@maroni/tezos";

import { TezSignPage } from "./TezSignPage";
import {
  act,
  dynamicModalContextMock,
  render,
  screen,
  userEvent,
  waitFor,
} from "../../../mocks/testUtils";
import { SuccessStep } from "../SuccessStep";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  executeOperations: vi.fn(),
  makeToolkit: vi.fn(),
}));

vi.mock("@maroni/tezos", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tezos")),
  makeToolkit: vi.fn(),
}));

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useGetSecretKey: vi.fn(),
}));

// oxlint-disable-next-line typescript/no-deprecated -- Keep coverage for legacy Ghostnet requests.
const legacyGhostnet = NetworkType.GHOSTNET;

describe("<TezSignPage />", () => {
  it("uses correct network", async () => {
    const store = makeStore();

    const user = userEvent.setup();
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
      operations: [mockTezOperation(0)],
      estimates: [executeParams({ fee: 123 })],
    };
    // ghostnet is no longer a default network — simulate a user-added network
    // matching the dApp's requested network type
    store.dispatch(networksActions.upsertNetwork(GHOSTNET));
    store.dispatch(networksActions.setCurrent(MAINNET));
    vi.mocked(useGetSecretKey).mockImplementation(() => () => Promise.resolve("secretKey"));

    vi.mocked(executeOperations).mockResolvedValue({ opHash: "ophash" } as BatchWalletOperation);
    vi.spyOn(WalletClient, "respond").mockResolvedValue();

    render(<TezSignPage message={message} operation={operation} />, { store });

    expect(screen.getByText("Ghostnet")).toBeVisible();
    expect(screen.queryByText("Mainnet")).not.toBeInTheDocument();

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

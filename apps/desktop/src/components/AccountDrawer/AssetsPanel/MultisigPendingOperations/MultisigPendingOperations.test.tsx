import {
  type MnemonicAccount,
  estimate,
  mockImplicitAccount,
  mockMnemonicAccount,
  mockMultisigAccount,
} from "@umami/core";
import { multisigPendingOpsFixtures } from "@umami/multisig";
import {
  addTestAccount,
  makeQueryClient,
  makeStore,
  setMultisigsData,
  setPendingOperationsData,
} from "@umami/state";
import { executeParams } from "@umami/test-utils";
import { MAINNET, mockImplicitAddress } from "@umami/tezos";

import { fireEvent, render, screen, within } from "../../../../mocks/testUtils";

import { MultisigPendingOperations } from ".";

vi.mock("@umami/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@umami/core")),
  estimate: vi.fn(),
}));

describe("<MultisigPendingOperations />", () => {
  it("displays multisig executable tez operations", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    vi.mocked(estimate).mockResolvedValueOnce({
      type: "implicit",
      operations: [],
      sender: mockImplicitAccount(0),
      signer: mockImplicitAccount(0),
      estimates: [executeParams()],
    });
    const multisig = {
      ...mockMultisigAccount(0),
      pendingOperationsBigmapId: 3,
    };
    setMultisigsData(queryClient, MAINNET, [multisig]);
    setPendingOperationsData(queryClient, MAINNET, multisigPendingOpsFixtures);

    const mockAccount: MnemonicAccount = mockMnemonicAccount(0, {
      address: mockImplicitAddress(0),
    });

    addTestAccount(store, mockAccount);

    render(<MultisigPendingOperations account={multisig} />, { store, queryClient });

    const allPending = screen.getAllByTestId(/multisig-pending-operation/);
    expect(allPending).toHaveLength(2);
    const { getByText } = within(
      screen.getByTestId("multisig-pending-operation-" + multisigPendingOpsFixtures[0]!.id)
    );
    const executeBtn = getByText(/execute/i);

    fireEvent.click(executeBtn);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Execute transaction" })).toBeInTheDocument();
  });
});

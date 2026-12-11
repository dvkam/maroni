import { type QueryClient } from "@tanstack/react-query";
import { estimate, mockImplicitAccount, mockMultisigAccount } from "@maroni/core";
import { multisigPendingOpsFixtures } from "@maroni/multisig";
import {
  type MaroniStore,
  makeQueryClient,
  makeStore,
  setMultisigsData,
  setPendingOperationsData,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET } from "@maroni/tezos";
import { getCombinedOperations, getRelatedTokenTransfers } from "@maroni/tzkt";

import { AssetsPanel } from "./AssetsPanel";
import { fireEvent, render, screen, waitFor } from "../../../mocks/testUtils";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  estimate: vi.fn(),
}));

vi.mock("@maroni/tzkt", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tzkt")),
  getCombinedOperations: vi.fn(),
  getRelatedTokenTransfers: vi.fn(),
}));

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("<AssetsPanel />", () => {
  describe("multisig account", () => {
    it("hides pending tab when no pending operations", async () => {
      vi.mocked(getCombinedOperations).mockResolvedValue([]);
      vi.mocked(getRelatedTokenTransfers).mockResolvedValue([]);

      const multisigAccount = mockMultisigAccount(0);
      render(<AssetsPanel account={multisigAccount} nfts={[]} tokens={[]} />, {
        store,
        queryClient,
      });
      await screen.findByTestId("account-card-operations-tab");

      expect(screen.queryByTestId("account-card-pending-tab-panel")).not.toBeInTheDocument();
    });

    it("displays pending tab when pending operations are present", async () => {
      vi.mocked(getCombinedOperations).mockResolvedValue([]);
      vi.mocked(getRelatedTokenTransfers).mockResolvedValue([]);

      vi.mocked(estimate).mockResolvedValueOnce({
        type: "implicit",
        operations: [],
        sender: mockImplicitAccount(0),
        signer: mockImplicitAccount(0),
        network: MAINNET,
        estimates: [executeParams()],
      });
      const multisig = {
        ...mockMultisigAccount(0),
        pendingOperationsBigmapId: 3,
      };
      setMultisigsData(queryClient, MAINNET, [multisig]);
      setPendingOperationsData(queryClient, MAINNET, multisigPendingOpsFixtures);

      render(<AssetsPanel account={multisig} nfts={[]} tokens={[]} />, { store, queryClient });
      await screen.findByTestId("account-card-operations-tab");

      expect(screen.getByTestId("account-card-pending-tab-panel")).toBeInTheDocument();
    });

    it("keeps tabs paired with their panels after the pending tab disappears", async () => {
      vi.mocked(getCombinedOperations).mockResolvedValue([]);
      vi.mocked(getRelatedTokenTransfers).mockResolvedValue([]);
      const multisig = { ...mockMultisigAccount(0), pendingOperationsBigmapId: 3 };
      setMultisigsData(queryClient, MAINNET, [multisig]);
      setPendingOperationsData(queryClient, MAINNET, multisigPendingOpsFixtures);
      render(<AssetsPanel account={multisig} nfts={[]} tokens={[]} />, { store, queryClient });
      expect(await screen.findByTestId("account-card-pending-tab-panel")).toBeVisible();

      setPendingOperationsData(queryClient, MAINNET, []);
      await waitFor(() => expect(screen.queryByText("Pending")).not.toBeInTheDocument());
      expect(screen.getByTestId("account-card-operations-tab-panel")).toBeVisible();

      fireEvent.click(screen.getByRole("tab", { name: "NFTs" }));
      expect(screen.getByTestId("account-card-nfts-tab-panel")).toBeVisible();
      expect(screen.getByTestId("account-card-operations-tab-panel")).not.toBeVisible();
    });
  });
});

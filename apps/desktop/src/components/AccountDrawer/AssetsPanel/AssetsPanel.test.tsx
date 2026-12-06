import { type QueryClient } from "@tanstack/react-query";
import { estimate, mockImplicitAccount, mockMultisigAccount } from "@umami/core";
import { multisigPendingOpsFixtures } from "@umami/multisig";
import {
  type UmamiStore,
  makeQueryClient,
  makeStore,
  setMultisigsData,
  setPendingOperationsData,
} from "@umami/state";
import { executeParams } from "@umami/test-utils";
import { MAINNET } from "@umami/tezos";
import { getCombinedOperations, getRelatedTokenTransfers } from "@umami/tzkt";

import { AssetsPanel } from "./AssetsPanel";
import { render, screen } from "../../../mocks/testUtils";

vi.mock("@umami/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@umami/core")),
  estimate: vi.fn(),
}));

vi.mock("@umami/tzkt", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@umami/tzkt")),
  getCombinedOperations: vi.fn(),
  getRelatedTokenTransfers: vi.fn(),
}));

let store: UmamiStore;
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
  });
});

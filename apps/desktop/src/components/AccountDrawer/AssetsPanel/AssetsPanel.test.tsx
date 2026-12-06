import { estimate, mockImplicitAccount, mockMultisigAccount } from "@umami/core";
import { multisigPendingOpsFixtures } from "@umami/multisig";
import { type UmamiStore, makeStore, multisigsActions } from "@umami/state";
import { executeParams } from "@umami/test-utils";
import { getCombinedOperations, getRelatedTokenTransfers } from "@umami/tzkt";

import { AssetsPanel } from "./AssetsPanel";
import { render, screen } from "../../../mocks/testUtils";

vi.mock("@umami/core", async () => ({
  ...await vi.importActual<typeof import("@umami/core")>("@umami/core"),
  estimate: vi.fn(),
}));

vi.mock("@umami/tzkt", async () => ({
  ...await vi.importActual<typeof import("@umami/tzkt")>("@umami/tzkt"),
  getCombinedOperations: vi.fn(),
  getRelatedTokenTransfers: vi.fn(),
}));

let store: UmamiStore;

beforeEach(() => {
  store = makeStore();
});

describe("<AssetsPanel />", () => {
  describe("multisig account", () => {
    it("hides pending tab when no pending operations", async () => {
      vi.mocked(getCombinedOperations).mockResolvedValue([]);
      vi.mocked(getRelatedTokenTransfers).mockResolvedValue([]);

      const multisigAccount = mockMultisigAccount(0);
      render(<AssetsPanel account={multisigAccount} nfts={[]} tokens={[]} />, { store });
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
      store.dispatch(multisigsActions.setMultisigs([multisig]));
      store.dispatch(multisigsActions.setPendingOperations(multisigPendingOpsFixtures));

      render(<AssetsPanel account={multisig} nfts={[]} tokens={[]} />, { store });
      await screen.findByTestId("account-card-operations-tab");

      expect(screen.getByTestId("account-card-pending-tab-panel")).toBeInTheDocument();
    });
  });
});

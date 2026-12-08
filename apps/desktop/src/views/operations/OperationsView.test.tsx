import { mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, addTestAccount, makeStore, networksActions } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";
import {
  type TzktCombinedOperation,
  getCombinedOperations,
  getRelatedTokenTransfers,
  mockTzktTezTransfer,
} from "@maroni/tzkt";

import { OperationsView } from "./OperationsView";
import { act, render, screen, userEvent, waitFor } from "../../mocks/testUtils";

vi.mock("@maroni/tzkt", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tzkt")),
  getCombinedOperations: vi.fn(),
  getRelatedTokenTransfers: vi.fn(),
}));

let store: MaroniStore;
beforeEach(() => {
  store = makeStore();
});

describe("OperationsView", () => {
  beforeEach(() => {
    addTestAccount(store, mockMnemonicAccount(1));
    addTestAccount(store, mockMnemonicAccount(2));
    store.dispatch(networksActions.setCurrent(MAINNET));
  });

  describe("without operations", () => {
    beforeEach(() => {
      vi.mocked(getCombinedOperations).mockResolvedValue([]);
      vi.mocked(getRelatedTokenTransfers).mockResolvedValue([]);
    });

    it("displays an empty state when no account filter applied", async () => {
      render(<OperationsView />, { store });

      await waitFor(() => {
        expect(screen.getByTestId("empty-state-message")).toBeVisible();
      });
      expect(screen.getByText("No operations to show")).toBeVisible();
      expect(screen.getByText("Your operations history will appear here...")).toBeVisible();
      expect(screen.queryByTestId("view-all-operations-button")).not.toBeInTheDocument();
    });

    it("displays an empty state when account filter applied", async () => {
      const user = userEvent.setup();
      render(<OperationsView />, { store });

      // filter by one of the accounts
      await act(() => user.click(screen.getByTestId("account-filter")));
      await act(() => user.click(screen.getAllByTestId("address-tile")[0]!));
      expect(screen.getAllByTestId("account-pill")).toHaveLength(1);

      await waitFor(() => expect(screen.getByTestId("empty-state-message")).toBeVisible());
      expect(screen.getByText("No operations to show")).toBeVisible();
      expect(screen.getByText("Your operations history will appear here...")).toBeVisible();
      expect(screen.queryByTestId("view-all-operations-button")).not.toBeInTheDocument();
    });
  });

  describe("with operations", () => {
    beforeEach(() => {
      vi.mocked(getRelatedTokenTransfers).mockResolvedValue([]);
      vi.mocked(getCombinedOperations).mockResolvedValue([
        {
          ...mockTzktTezTransfer(
            mockMnemonicAccount(1).address.pkh,
            mockImplicitAccount(0).address.pkh,
            1000000
          ),
          id: 1,
        } as TzktCombinedOperation,
        {
          ...mockTzktTezTransfer(
            mockImplicitAccount(0).address.pkh,
            mockMnemonicAccount(1).address.pkh,
            2000000
          ),
          id: 2,
        } as TzktCombinedOperation,
      ]);
    });

    it("hides empty state component", async () => {
      render(<OperationsView />, { store });

      await waitFor(() => {
        expect(screen.queryByTestId("empty-state-message")).not.toBeInTheDocument();
      });
    });
  });
});

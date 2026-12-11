import { mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeStore,
  networksActions,
} from "@maroni/state";
import { GHOSTNET, MAINNET, formatPkh } from "@maroni/tezos";
import {
  type TzktCombinedOperation,
  getCombinedOperations,
  getRelatedTokenTransfers,
  mockTzktTezTransfer,
} from "@maroni/tzkt";

import { Activity } from "./Activity";
import { act, render, screen, userEvent, waitFor } from "../../testUtils";

vi.mock("@maroni/tzkt", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tzkt")),
  getCombinedOperations: vi.fn(),
  getRelatedTokenTransfers: vi.fn(),
}));

let store: MaroniStore;
const account = mockImplicitAccount(0);

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
});

describe("<Activity />", () => {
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

    it("displays an empty state", async () => {
      render(<Activity />, { store });

      await waitFor(() => {
        expect(screen.getByTestId("empty-state-message")).toBeVisible();
      });
      expect(screen.getByText("Buy tez now")).toBeVisible();
      expect(
        screen.getByText("You need tez to take part in any activity. Buy some to get started.")
      ).toBeVisible();
      expect(screen.queryByTestId("view-all-operations-button")).not.toBeInTheDocument();
    });

    it("has correct mainnet Buy tez link", async () => {
      store.dispatch(networksActions.setCurrent(MAINNET));
      render(<Activity />, { store });

      await waitFor(() => {
        expect(screen.getByTestId("empty-state-message")).toBeVisible();
      });
      const link = screen.getByRole("link", { name: "Buy tez now" });
      expect(link).toHaveAttribute(
        "href",
        `https://widget.wert.io/default/widget/?commodity=XTZ&address=${account.address.pkh}&network=tezos&commodity_id=xtz.simple.tezos`
      );
    });

    it("has correct ghostnet Buy tez link", async () => {
      store.dispatch(networksActions.setCurrent(GHOSTNET));
      render(<Activity />, { store });

      await waitFor(() => {
        expect(screen.getByTestId("empty-state-message")).toBeVisible();
      });
      const link = screen.getByRole("link", { name: "Buy tez now" });
      expect(link).toBeVisible();
      expect(link).toHaveAttribute("href", "https://faucet.ghostnet.teztnets.com/");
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
      render(<Activity />, { store });

      await waitFor(() =>
        expect(screen.queryByTestId("empty-state-message")).not.toBeInTheDocument()
      );

      await waitFor(() => expect(screen.getAllByTestId(/operation-tile-/).length).toEqual(2));
    });

    it("opens the export dialog for the account it shows", async () => {
      const user = userEvent.setup();
      render(<Activity />, { store });

      await act(async () => user.click(await screen.findByRole("button", { name: "Export" })));

      expect(await screen.findByRole("heading", { name: "Export activity" })).toBeVisible();
      expect(
        screen.getByRole("checkbox", { name: `${account.label} ${formatPkh(account.address.pkh)}` })
      ).toBeChecked();
      expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(1);
    });
  });

  describe("when user is unverified", () => {
    beforeEach(() => {
      store.dispatch(
        accountsActions.setIsVerified({
          pkh: account.address.pkh,
          isVerified: false,
        })
      );
    });

    it("renders verify message", async () => {
      render(<Activity />, { store });

      await waitFor(() => {
        expect(screen.getByTestId("verify-message")).toBeVisible();
      });
    });
  });
});

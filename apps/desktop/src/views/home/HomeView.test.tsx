import { mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import { addTestAccounts, makeStore } from "@maroni/state";
import { getCombinedOperations, getRelatedTokenTransfers } from "@maroni/tzkt";

import { HomeView } from "./HomeView";
import { fireEvent, render, screen } from "../../mocks/testUtils";

vi.mock("@maroni/tzkt", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tzkt")),
  getCombinedOperations: vi.fn(),
  getRelatedTokenTransfers: vi.fn(),
}));

describe("<HomeView />", () => {
  test("Clicking an account tile displays Account card drawer and marks account as selected", async () => {
    const store = makeStore();
    addTestAccounts(store, [
      mockMnemonicAccount(0),
      mockMnemonicAccount(1),
      mockMnemonicAccount(2),
    ]);
    vi.mocked(getCombinedOperations).mockResolvedValue([]);
    vi.mocked(getRelatedTokenTransfers).mockResolvedValue([]);

    render(<HomeView />, { store });

    const el = screen.getByTestId("account-tile-" + mockImplicitAccount(1).address.pkh);
    fireEvent.click(el);

    await screen.findByTestId("account-card-" + mockImplicitAccount(1).address.pkh);
    await screen.findByTestId("account-tile-" + mockImplicitAccount(1).address.pkh + "-selected");
  });
});

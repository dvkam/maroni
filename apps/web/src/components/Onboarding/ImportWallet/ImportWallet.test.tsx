import { mockImplicitAccount } from "@maroni/core";
import { addTestAccount, makeStore } from "@maroni/state";

import { ImportWallet } from "./ImportWallet";
import { renderInModal, screen, waitFor } from "../../../testUtils";

vi.mock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useBreakpointValue: vi.fn(map => map["lg"]),
}));

describe("<ImportWallet />", () => {
  it.each(["Seed phrase", "Secret key"])("renders %s tab", async tabName => {
    await renderInModal(<ImportWallet />);

    await waitFor(() => expect(screen.getByText(tabName)).toBeVisible());
  });

  describe("when the user has not onboarded", () => {
    it("renders the Backup tab", async () => {
      await renderInModal(<ImportWallet />);

      await waitFor(() => expect(screen.getByText("Backup")).toBeVisible());
    });
  });

  describe("when the user has onboarded", () => {
    it("does not render the Backup tab", async () => {
      const store = makeStore();
      addTestAccount(store, mockImplicitAccount(0));

      await renderInModal(<ImportWallet />, store);

      expect(screen.queryByText("Backup")).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByText("Ledger")).toBeVisible());
    });
  });
});

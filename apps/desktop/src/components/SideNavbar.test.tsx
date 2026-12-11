import { makeAccountOperations, mockImplicitAccount, mockTezOperation } from "@maroni/core";
import { type MaroniStore, batchesActions, makeStore, networksActions } from "@maroni/state";
import { GHOSTNET, MAINNET, type Network } from "@maroni/tezos";

import { SideNavbar } from "./SideNavbar";
import { act, render, screen, userEvent, within } from "../mocks/testUtils";

const queue = (store: MaroniStore, count: number, network: Network = MAINNET) =>
  store.dispatch(
    batchesActions.add({
      network,
      operations: makeAccountOperations(
        mockImplicitAccount(0),
        mockImplicitAccount(0),
        Array.from({ length: count }, () => mockTezOperation(0))
      ),
    })
  );

const MENU_ITEM_LABELS = [
  "Accounts",
  "NFTs",
  "Operations",
  "Tokens",
  "Batch",
  "Address Book",
  "Settings",
  "Help",
];

describe("<SideNavbar />", () => {
  it("is expanded by default", () => {
    render(<SideNavbar />);

    expect(screen.getByTestId("side-navbar")).toBeInTheDocument();
    expect(screen.queryByTestId("side-navbar-collapsed")).not.toBeInTheDocument();
  });

  it("collapses/expands when the collapse button is clicked", async () => {
    const user = userEvent.setup();
    render(<SideNavbar />);

    await act(() => user.click(screen.getByTestId("collapse-menu-button")));

    expect(screen.getByTestId("side-navbar-collapsed")).toBeInTheDocument();
    expect(screen.queryByTestId("side-navbar")).not.toBeInTheDocument();

    await act(() => user.click(screen.getByTestId("collapse-menu-button")));

    expect(screen.getByTestId("side-navbar")).toBeInTheDocument();
    expect(screen.queryByTestId("side-navbar-collapsed")).not.toBeInTheDocument();
  });

  describe("expanded", () => {
    it("renders the logo", () => {
      render(<SideNavbar />);

      expect(screen.getByTestId("maki-logo")).toBeInTheDocument();
    });

    it("renders the network selector", () => {
      render(<SideNavbar />);

      expect(screen.getByTestId("network-selector")).toBeInTheDocument();
    });

    it("renders the balance if available", () => {
      render(<SideNavbar />);

      expect(screen.getByTestId("total-balance")).toBeInTheDocument();
    });

    it("renders menu item labels", () => {
      render(<SideNavbar />);

      MENU_ITEM_LABELS.forEach(label => {
        expect(screen.getByText(label, { exact: true })).toBeInTheDocument();
      });
    });
  });

  describe("collapsed", () => {
    it("hides the logo", async () => {
      const user = userEvent.setup();
      render(<SideNavbar />);

      await act(() => user.click(screen.getByTestId("collapse-menu-button")));

      expect(screen.queryByTestId("maki-logo")).not.toBeInTheDocument();
    });

    it("hides the network selector", async () => {
      const user = userEvent.setup();
      render(<SideNavbar />);

      await act(() => user.click(screen.getByTestId("collapse-menu-button")));

      expect(screen.queryByTestId("network-selector")).not.toBeInTheDocument();
    });

    it("hides the balance", async () => {
      const user = userEvent.setup();
      render(<SideNavbar />);

      await act(() => user.click(screen.getByTestId("collapse-menu-button")));

      expect(screen.queryByTestId("total-balance")).not.toBeInTheDocument();
    });

    it("hides the menu item labels", async () => {
      const user = userEvent.setup();
      render(<SideNavbar />);

      await act(() => user.click(screen.getByTestId("collapse-menu-button")));

      MENU_ITEM_LABELS.forEach(label => {
        expect(screen.queryByText(label)).not.toBeInTheDocument();
      });
    });

    it("still names every item, and shows the batch count over the icon", async () => {
      const user = userEvent.setup();
      const store = makeStore();
      queue(store, 120);
      render(<SideNavbar />, { store });

      await act(() => user.click(screen.getByTestId("collapse-menu-button")));

      MENU_ITEM_LABELS.filter(label => label !== "Batch").forEach(label => {
        expect(screen.getByRole("link", { name: label })).toBeInTheDocument();
      });
      const batch = screen.getByRole("link", { name: "Batch, 120 operations" });
      expect(within(batch).getByTestId("batch-count")).toHaveTextContent(/^99\+$/);
    });
  });

  describe("batch count", () => {
    let store: MaroniStore;
    beforeEach(() => {
      store = makeStore();
    });

    it("shows no count and says the batch is empty when nothing is queued", () => {
      render(<SideNavbar />, { store });

      expect(screen.getByRole("link", { name: "Batch, empty" })).toBeInTheDocument();
      expect(screen.queryByTestId("batch-count")).not.toBeInTheDocument();
    });

    it("counts one operation", () => {
      queue(store, 1);
      render(<SideNavbar />, { store });

      const batch = screen.getByRole("link", { name: "Batch, 1 operation" });
      expect(within(batch).getByTestId("batch-count")).toHaveTextContent(/^1$/);
    });

    it("counts the operations of every account on the selected network only", () => {
      queue(store, 3);
      store.dispatch(
        batchesActions.add({
          network: MAINNET,
          operations: makeAccountOperations(mockImplicitAccount(1), mockImplicitAccount(1), [
            mockTezOperation(0),
          ]),
        })
      );
      queue(store, 2, GHOSTNET);
      render(<SideNavbar />, { store });

      const batch = screen.getByRole("link", { name: "Batch, 4 operations" });
      expect(within(batch).getByTestId("batch-count")).toHaveTextContent(/^4$/);

      act(() => {
        store.dispatch(networksActions.setCurrent(GHOSTNET));
      });

      expect(screen.getByRole("link", { name: "Batch, 2 operations" })).toBeInTheDocument();
      expect(screen.getByTestId("batch-count")).toHaveTextContent(/^2$/);
    });
  });
});

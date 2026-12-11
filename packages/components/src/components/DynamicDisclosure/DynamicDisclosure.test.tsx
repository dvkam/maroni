import {
  DynamicDisclosureProvider,
  useDynamicDrawer,
  useDynamicDrawerContext,
  useDynamicModal,
  useDynamicModalContext,
} from "./DynamicDisclosure";
import { act, render, renderHook, screen, userEvent, waitFor } from "../../testUtils";
import { ModalContent } from "../../ui";

const MenuItem = () => {
  const { openWith } = useDynamicModalContext();
  return (
    <button
      onClick={() => {
        void openWith(<ModalContent aria-label="Log out">Are you sure?</ModalContent>);
      }}
      type="button"
    >
      Sign Out
    </button>
  );
};

const useDisclosures = () => ({
  modal: useDynamicModalContext(),
  drawer: useDynamicDrawerContext(),
});

// Opens and closes a modal first, as the app does with the security tips: the portal of a closed
// modal left in the page would come before a drawer opened later, and the drawer would hide it.
const openFromDrawer = async () => {
  const user = userEvent.setup();
  const view = renderHook(useDisclosures, { wrapper: DynamicDisclosureProvider });
  await act(async () => view.result.current.modal.openWith(<ModalContent>Tips</ModalContent>));
  act(() => {
    view.result.current.modal.onClose();
  });
  await act(async () => view.result.current.drawer.openWith(<MenuItem />));
  const signOut = screen.getByRole("button", { name: "Sign Out" });
  await user.click(signOut);
  return { user, signOut };
};

describe("DynamicDisclosure", () => {
  describe("useDynamicModal", () => {
    it("is closed by default", () => {
      const view = renderHook(() => useDynamicModal());
      expect(view.result.current.isOpen).toBe(false);
    });

    it("opens a modal with the provided content", async () => {
      const view = renderHook(() => useDynamicModal());
      await act(async () => view.result.current.openWith(<div>test data</div>));
      expect(view.result.current.isOpen).toBe(true);
      render(view.result.current.content);
      expect(screen.getByText("test data")).toBeInTheDocument();
    });

    it("replaces the current content with the new one", async () => {
      const view = renderHook(() => useDynamicModal());
      await act(async () => view.result.current.openWith(<div>test data</div>));
      await act(async () => view.result.current.openWith(<div>test2 data</div>));
      expect(view.result.current.isOpen).toBe(true);
      render(view.result.current.content);
      expect(screen.queryByText("test data")).not.toBeInTheDocument();
      expect(screen.getByText("test2 data")).toBeVisible();
    });

    it("closes the modal", async () => {
      const view = renderHook(() => useDynamicModal());
      await act(async () => view.result.current.openWith(<div>test data</div>));
      act(() => {
        view.result.current.onClose();
      });
      expect(view.result.current.isOpen).toBe(false);
      render(view.result.current.content);
      expect(screen.queryByText("test data")).not.toBeInTheDocument();
    });

    it("calls the onClose callback when the modal is closed", async () => {
      const onClose = vi.fn();
      const view = renderHook(() => useDynamicModal());
      await act(async () => view.result.current.openWith(<div>test data</div>, { onClose }));
      act(() => {
        view.result.current.onClose();
      });
      expect(onClose).toHaveBeenCalled();
    });

    it("says which modal is open, by the id it was opened with", async () => {
      const view = renderHook(() => useDynamicModal());
      expect(view.result.current.activeModalId).toBeNull();

      await act(async () => view.result.current.openWith(<div>first</div>));
      // Opened without an id: something is open, but it has no name.
      expect(view.result.current.activeModalId).toBe("open");

      await act(async () =>
        view.result.current.openWith(<div>second</div>, { modalId: "import-wallet", size: "xl" })
      );
      expect(view.result.current.activeModalId).toBe("import-wallet");
      // The id is for the app; it is not handed on to the modal element.
      expect(Object.keys(view.result.current.props).toSorted()).toEqual(["onClose", "size"]);

      act(() => {
        view.result.current.goBack();
      });
      expect(view.result.current.activeModalId).toBe("open");

      act(() => {
        view.result.current.onClose();
      });
      expect(view.result.current.activeModalId).toBeNull();
    });
  });

  describe("useDynamicDrawer", () => {
    it("is closed by default", () => {
      const view = renderHook(() => useDynamicDrawer());
      expect(view.result.current.isOpen).toBe(false);
    });

    it("opens a modal with the provided content", async () => {
      const view = renderHook(() => useDynamicDrawer());
      await act(async () => view.result.current.openWith(<div>test data</div>));
      expect(view.result.current.isOpen).toBe(true);
      render(view.result.current.content);
      expect(screen.getByText("test data")).toBeVisible();
    });

    it("replaces the current content with the new one", async () => {
      const view = renderHook(() => useDynamicDrawer());
      await act(async () => view.result.current.openWith(<div>test data</div>));
      await act(async () => view.result.current.openWith(<div>test2 data</div>));
      expect(view.result.current.isOpen).toBe(true);
      render(view.result.current.content);
      expect(screen.queryByText("test data")).not.toBeInTheDocument();
      expect(screen.getByText("test2 data")).toBeVisible();
    });

    it("closes the modal", async () => {
      const view = renderHook(() => useDynamicDrawer());
      await act(async () => view.result.current.openWith(<div>test data</div>));
      act(() => {
        view.result.current.onClose();
      });
      expect(view.result.current.isOpen).toBe(false);
      render(view.result.current.content);
      expect(screen.queryByText("test data")).not.toBeInTheDocument();
    });

    it("calls the onClose callback when the modal is closed", async () => {
      const onClose = vi.fn();
      const view = renderHook(() => useDynamicDrawer());
      await act(async () => view.result.current.openWith(<div>test data</div>, { onClose }));
      act(() => {
        view.result.current.onClose();
      });
      expect(onClose).toHaveBeenCalled();
    });
  });

  describe("goBack functionality", () => {
    it("should go back one step when goBack is called without parameters", async () => {
      const { result } = renderHook(() => useDynamicModalContext());

      await act(async () => {
        await result.current.openWith(<div>First</div>);
        await result.current.openWith(<div>Second</div>);
      });

      expect(result.current.isOpen).toBe(true);
      expect(result.current.hasPrevious).toBe(true);

      act(() => {
        result.current.goBack();
      });

      expect(result.current.isOpen).toBe(true);
      expect(result.current.hasPrevious).toBe(false);
    });

    it("should update hasPrevious correctly", async () => {
      const { result } = renderHook(() => useDynamicModalContext());

      expect(result.current.hasPrevious).toBe(false);

      await act(async () => {
        await result.current.openWith(<div>First</div>);
      });

      expect(result.current.hasPrevious).toBe(false);

      await act(async () => {
        await result.current.openWith(<div>Second</div>);
      });

      expect(result.current.hasPrevious).toBe(true);

      act(() => {
        result.current.goBack();
      });

      expect(result.current.hasPrevious).toBe(false);
    });

    describe("goToIndex functionality", () => {
      it("goToIndex should go back to specific index when is called with a valid index", async () => {
        const { result } = renderHook(() => useDynamicModalContext());

        await act(async () => {
          await result.current.openWith(<div>First</div>);
        });

        await act(async () => {
          await result.current.openWith(<div>Second</div>);
        });

        await act(async () => {
          await result.current.openWith(<div>Third</div>);
        });

        expect(result.current.hasPrevious).toBe(true);

        act(() => {
          result.current.goToIndex(0);
        });

        expect(result.current.hasPrevious).toBe(false);
        expect(screen.getByText("First")).toBeVisible();
      });

      it("goToIndex should go back one step when is called with out-of-bounds index", async () => {
        const { result } = renderHook(() => useDynamicModalContext());

        await act(async () => {
          await result.current.openWith(<div>First</div>);
          await result.current.openWith(<div>Second</div>);
          await result.current.openWith(<div>Third</div>);
        });

        expect(result.current.isOpen).toBe(true);
        expect(result.current.hasPrevious).toBe(true);

        act(() => {
          result.current.goToIndex(5);
        });

        expect(result.current.isOpen).toBe(true);
        expect(result.current.hasPrevious).toBe(true);
        expect(screen.getByText("Second")).toBeVisible();
      });
    });
  });

  describe("a modal opened from an open drawer", () => {
    it("leaves no portal behind when a modal closes", async () => {
      const view = renderHook(useDisclosures, { wrapper: DynamicDisclosureProvider });
      await act(async () => view.result.current.modal.openWith(<ModalContent>Tips</ModalContent>));
      expect(document.querySelectorAll("[data-base-ui-portal]")).toHaveLength(1);

      act(() => {
        view.result.current.modal.onClose();
      });

      expect(document.querySelectorAll("[data-base-ui-portal]")).toHaveLength(0);
    });

    it("comes after the drawer in the page and is the only dialog that can be reached", async () => {
      await openFromDrawer();

      const confirmation = screen.getByRole("dialog", { name: "Log out" });
      const menu = screen
        .getByRole("button", { name: "Sign Out", hidden: true })
        .closest("[role=dialog]");
      expect(menu?.compareDocumentPosition(confirmation)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(screen.getAllByRole("dialog")).toEqual([confirmation]);
      await waitFor(() => {
        expect(confirmation.contains(document.activeElement)).toBe(true);
      });
    });

    it("closes on Escape before the drawer and returns focus to the drawer", async () => {
      const { user, signOut } = await openFromDrawer();
      const confirmation = screen.getByRole("dialog", { name: "Log out" });
      await waitFor(() => {
        expect(confirmation.contains(document.activeElement)).toBe(true);
      });

      await user.keyboard("{Escape}");

      await waitFor(() => {
        expect(screen.queryByRole("dialog", { name: "Log out" })).not.toBeInTheDocument();
      });
      expect(screen.getByRole("dialog")).toContainElement(signOut);
      await waitFor(() => {
        expect(signOut).toHaveFocus();
      });
    });
  });
});

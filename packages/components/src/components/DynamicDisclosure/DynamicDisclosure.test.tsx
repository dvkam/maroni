import { useDynamicDrawer, useDynamicModal, useDynamicModalContext } from "./DynamicDisclosure";
import { act, render, renderHook, screen } from "../../testUtils";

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
});

import { useDynamicModalContext } from "@maroni/components";

import { ConfirmationModal } from "./ConfirmationModal";
import { act, fireEvent, render, renderHook, screen, userEvent, waitFor } from "../mocks/testUtils";

describe("<ConfirmationModal />", () => {
  it("shows title", () => {
    render(<ConfirmationModal buttonLabel="test" onSubmit={vi.fn()} title="Some title" />);
    expect(screen.getByRole("heading")).toHaveTextContent("Some title");
  });

  it("shows description", () => {
    render(
      <ConfirmationModal
        buttonLabel="test"
        description="Some description"
        onSubmit={vi.fn()}
        title="Some title"
      />
    );
    expect(screen.getByTestId("description")).toHaveTextContent("Some description");
  });

  it("doesn't render body if no description is provided", () => {
    render(<ConfirmationModal buttonLabel="test" onSubmit={vi.fn()} title="Some title" />);
    expect(screen.queryByTestId("description")).not.toBeInTheDocument();
  });

  it("executes the passed in onSubmit callback", () => {
    const onSubmit = vi.fn();
    render(
      <ConfirmationModal buttonLabel="Do dangerous things" onSubmit={onSubmit} title="Some title" />
    );
    const submitButton = screen.getByRole("button", { name: "Do dangerous things" });
    expect(submitButton).toBeInTheDocument();

    fireEvent.click(submitButton);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  describe("Cancel", () => {
    const open = async (onSubmit = vi.fn()) => {
      const { result } = renderHook(() => useDynamicModalContext());
      await act(() =>
        result.current.openWith(
          <ConfirmationModal buttonLabel="Clear batch" onSubmit={onSubmit} title="Clear batch" />
        )
      );
      return onSubmit;
    };

    it("stands before the action and has the focus when the dialog opens", async () => {
      await open();

      const cancel = await screen.findByRole("button", { name: "Cancel" });
      const action = screen.getByRole("button", { name: "Clear batch" });
      await waitFor(() => expect(cancel).toHaveFocus());
      expect(
        cancel.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    it("closes the dialog without doing what it warns about", async () => {
      const user = userEvent.setup();
      const onSubmit = await open();

      await act(() => user.click(screen.getByRole("button", { name: "Cancel" })));

      expect(onSubmit).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: "Clear batch" })).not.toBeInTheDocument()
      );
    });
  });
});

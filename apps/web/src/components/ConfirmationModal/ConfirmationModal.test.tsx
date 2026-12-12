import { ConfirmationModal } from "./ConfirmationModal";
import { act, renderInModal, screen, userEvent, waitFor } from "../../testUtils";

describe("<ConfirmationModal />", () => {
  it("shows the description in the same render as the confirm button", async () => {
    await renderInModal(
      <ConfirmationModal
        buttonLabel="Remove"
        description={
          <>
            {"This removes the account.\n\n"}
            <b>Make sure your mnemonic phrase is securely saved.</b>
          </>
        }
        onSubmit={vi.fn()}
        title="Remove account"
      />
    );

    await waitFor(() => expect(screen.getByRole("button", { name: "Remove" })).toBeVisible());

    expect(screen.getByText(text => text.includes("This removes the account."))).toBeVisible();
    const warning = screen.getByText("Make sure your mnemonic phrase is securely saved.");
    expect(warning).toBeVisible();
    expect(warning.tagName).toBe("B");
  });

  it("offers Cancel next to the action and opens with the focus on it", async () => {
    await renderInModal(
      <ConfirmationModal
        buttonLabel="Clear batch"
        description="Remove all 2 operations? This cannot be undone."
        onSubmit={vi.fn()}
        title="Clear batch"
      />
    );

    const cancel = await screen.findByRole("button", { name: "Cancel" });
    const action = screen.getByRole("button", { name: "Clear batch" });
    await waitFor(() => expect(cancel).toHaveFocus());
    expect(action).not.toHaveFocus();
    // Cancel comes first, the action after it.
    expect(cancel.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("closes on Cancel without doing what it asks about", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    await renderInModal(
      <ConfirmationModal buttonLabel="Clear batch" onSubmit={onSubmit} title="Clear batch" />
    );

    await act(() => user.click(screen.getByRole("button", { name: "Cancel" })));

    expect(onSubmit).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Clear batch" })).not.toBeInTheDocument()
    );
  });

  it("renders a string description as text, not as HTML", async () => {
    const description = '<b>not bold</b><img src="x" alt="injected" />';

    await renderInModal(
      <ConfirmationModal
        buttonLabel="Remove"
        description={description}
        onSubmit={vi.fn()}
        title="Remove account"
      />
    );

    await waitFor(() => expect(screen.getByRole("button", { name: "Remove" })).toBeVisible());

    expect(screen.getByText(description)).toBeVisible();
    expect(screen.queryByAltText("injected")).not.toBeInTheDocument();
    expect(screen.queryByText("not bold")).not.toBeInTheDocument();
  });
});

import { ConfirmationModal } from "./ConfirmationModal";
import { renderInModal, screen, waitFor } from "../../testUtils";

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

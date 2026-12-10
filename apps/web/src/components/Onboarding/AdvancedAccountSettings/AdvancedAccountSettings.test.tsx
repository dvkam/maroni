import { Button } from "@maroni/components/ui";
import { useAppForm } from "@maroni/components";
import { type Curves } from "@taquito/signer";
import { defaultDerivationPathTemplate } from "@maroni/tezos";

import { AdvancedAccountSettings, CURVES } from "./AdvancedAccountSettings";
import { act, fireEvent, render, screen, userEvent, waitFor } from "../../../testUtils";

const TestComponent = ({ onSubmit }: { onSubmit: () => void }) => {
  const form = useAppForm({
    defaultValues: {
      derivationPath: defaultDerivationPathTemplate,
      curve: "ed25519" as Curves,
    },
    onSubmit: () => {
      onSubmit();
    },
  });

  return (
    <form.AppForm>
      <form
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <AdvancedAccountSettings />
        <Button type="submit">Submit</Button>
      </form>
    </form.AppForm>
  );
};

describe("<AdvancedAccountSettings />", () => {
  it("requires a derivation path", async () => {
    const user = userEvent.setup();
    render(<TestComponent onSubmit={() => {}} />);

    await act(() => user.click(screen.getByText("Advanced")));
    const input = screen.getByLabelText("Derivation path");
    await act(() => user.clear(input));
    fireEvent.blur(input);

    await waitFor(() => expect(screen.getByText("Derivation path is required")).toBeVisible());
  });

  it.each(CURVES)("has %s curve option", async curve => {
    const user = userEvent.setup();

    render(<TestComponent onSubmit={() => {}} />);

    await act(() => user.click(screen.getByText("Advanced")));

    await waitFor(() => expect(screen.getByRole("button", { name: curve })).toBeVisible());
  });

  it("restores the default derivation on reset click", async () => {
    const user = userEvent.setup();
    render(<TestComponent onSubmit={() => {}} />);

    const input = screen.getByLabelText("Derivation path");
    await act(() => user.clear(input));
    await act(() => user.click(screen.getByText("Reset")));

    await waitFor(() => expect(input).toHaveValue("44'/1729'/?'/0'"));
  });
});

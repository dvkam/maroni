import { fireEvent, render, screen, waitFor } from "../testUtils";
import { type MaroniUi, installMaroniUi } from "../utils/maroniUi";

import { useAppForm } from "./formContext";
import { MnemonicWordField } from "./MnemonicWordField";

const MnemonicFixture = () => {
  const form = useAppForm({
    defaultValues: { word: "" },
  });

  return (
    <form.AppForm>
      <form.AppField name="word">
        {() => <MnemonicWordField inputProps={{ placeholder: "Word 1" }} />}
      </form.AppField>
    </form.AppForm>
  );
};

describe("<MnemonicWordField />", () => {
  it("disables autocomplete, autocorrect, autocapitalize, and spellcheck on seed inputs", () => {
    render(<MnemonicFixture />);

    const input = screen.getByTestId("mnemonic-input");
    expect(input).toHaveAttribute("autocomplete", "off");
    expect(input).toHaveAttribute("autocapitalize", "none");
    expect(input).toHaveAttribute("autocorrect", "off");
    expect(input).toHaveAttribute("spellcheck", "false");
  });

  it("filters BIP39 suggestions, selects on mouse down, and hides on exact match or blur", async () => {
    render(<MnemonicFixture />);

    const input = screen.getByTestId("mnemonic-input");
    fireEvent.focus(input);
    expect(screen.queryByTestId("suggestions")).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: "abs" } });
    expect(await screen.findByTestId("suggestions")).toBeInTheDocument();
    expect(screen.getAllByTestId("suggestion").map(el => el.textContent)).toEqual([
      "absent",
      "absorb",
      "abstract",
      "absurd",
    ]);

    fireEvent.mouseDown(screen.getByText("absorb"));
    await waitFor(() => expect(input).toHaveValue("absorb"));
    expect(screen.queryByTestId("suggestions")).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: "abs" } });
    expect(await screen.findByTestId("suggestions")).toBeInTheDocument();
    fireEvent.blur(input);
    expect(screen.queryByTestId("suggestions")).not.toBeInTheDocument();
  });

  it("supports keyboard navigation and redacts private seed text in window.maroniApi", async () => {
    installMaroniUi(window);
    const api = (window as Window & { maroniApi?: MaroniUi }).maroniApi!;

    render(<MnemonicFixture />);

    const input = screen.getByTestId("mnemonic-input");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "abs" } });
    expect(await screen.findByTestId("suggestions")).toBeInTheDocument();

    const controls = api.list();
    expect(controls.map(item => item.label)).toContain("Word 1");
    expect(controls.map(item => item.label)).toContain("Seed phrase suggestion 1");
    expect(JSON.stringify(controls)).not.toContain("absent");
    expect(JSON.stringify(controls)).not.toContain("absorb");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(input).toHaveValue("absorb"));
    expect(screen.queryByTestId("suggestions")).not.toBeInTheDocument();
  });
});

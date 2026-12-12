import { type MaroniUi, installMaroniUi, useAppForm } from "@maroni/components";
import { type Contact, mockImplicitContact } from "@maroni/core";
import { type MaroniStore, contactsActions, makeStore } from "@maroni/state";
import { mockImplicitAddress } from "@maroni/tezos";

import { AddressAutocomplete } from "./AddressAutocomplete";
import { act, fireEvent, render, screen, userEvent, within } from "../../mocks/testUtils";

type FormFields = { destination: string };

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

const TestComponent = ({
  defaultDestination = "",
  allowUnknown = true,
  contacts = [mockImplicitContact(0), mockImplicitContact(1), mockImplicitContact(2)],
  label = "",
  keepValid,
}: {
  defaultDestination?: string;
  contacts?: Contact[];
  allowUnknown?: boolean;
  label?: string;
  keepValid?: boolean;
}) => {
  const form = useAppForm({ defaultValues: { destination: defaultDestination } as FormFields });

  return (
    <form.AppForm>
      <form.AppField name="destination">
        {() => (
          <AddressAutocomplete
            allowUnknown={allowUnknown}
            contacts={contacts}
            {...(keepValid !== undefined ? { keepValid } : {})}
            label={label}
          />
        )}
      </form.AppField>
    </form.AppForm>
  );
};

describe("<AddressAutocomplete />", () => {
  it("shows a selected address when the user types a valid pkh", () => {
    render(<TestComponent />, { store });

    const address = mockImplicitAddress(7).pkh;
    const rawInput = screen.getByLabelText("destination");
    const realInput = screen.getByTestId("real-address-input-destination");
    fireEvent.change(rawInput, { target: { value: address } });

    expect(screen.getByTestId(`selected-address-tile-${address}`)).toBeVisible();
    expect(rawInput).not.toBeInTheDocument();
    expect(realInput).toHaveValue(address);
  });

  test("the input is never shown when keepValid is set to true, but suggestions are available", () => {
    render(<TestComponent defaultDestination={mockImplicitContact(0).pkh} keepValid />, { store });

    const realInput = screen.getByTestId("real-address-input-destination");
    expect(realInput).toHaveValue(mockImplicitContact(0).pkh);
    expect(screen.queryByLabelText("destination")).not.toBeInTheDocument();
    expect(screen.queryByTestId("suggestions-list")).not.toBeInTheDocument();

    // right icon
    expect(screen.queryByTestId("clear-input-button")).not.toBeInTheDocument();
    expect(screen.getByTestId("chevron-icon")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Show address suggestions" }));
    expect(realInput).toHaveValue(mockImplicitContact(0).pkh);
    expect(screen.queryByLabelText("destination")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("suggestions-list")).queryAllByRole("listitem")).toHaveLength(
      3
    );
  });

  describe("keyboard and names", () => {
    it("names the input by the field's visible label", () => {
      render(<TestComponent label="From" />, { store });

      expect(screen.getByRole("textbox", { name: "From" })).toBeInTheDocument();
      expect(screen.queryByLabelText("destination")).not.toBeInTheDocument();
    });

    it("reaches the selected address with Tab and clears it with Enter, keeping the focus in the field", async () => {
      const user = userEvent.setup();
      render(<TestComponent defaultDestination={mockImplicitContact(1).pkh} label="From" />, {
        store,
      });

      expect(screen.getByRole("group", { name: "From" })).toHaveTextContent(
        mockImplicitContact(1).pkh.slice(0, 5)
      );
      const clear = screen.getByRole("button", { name: "Clear address" });
      for (let stop = 0; stop < 5 && document.activeElement !== clear; stop++) {
        await act(() => user.tab());
      }
      expect(clear).toHaveFocus();

      await act(() => user.keyboard("{Enter}"));

      expect(screen.getByTestId("real-address-input-destination")).toHaveValue("");
      expect(screen.getByRole("textbox", { name: "From" })).toHaveFocus();
    });

    it("clears the selected address with Space, as with a press anywhere on it", async () => {
      const user = userEvent.setup();
      render(<TestComponent defaultDestination={mockImplicitContact(1).pkh} label="From" />, {
        store,
      });

      screen.getByRole("button", { name: "Clear address" }).focus();
      await act(() => user.keyboard(" "));

      expect(screen.getByTestId("real-address-input-destination")).toHaveValue("");
    });
  });

  it("hides suggestions by default", () => {
    render(<TestComponent />, { store });
    expect(screen.queryByTestId("suggestions-list")).not.toBeInTheDocument();
  });

  it("shows suggestions when the input is focused", () => {
    render(<TestComponent />, { store });

    const rawInput = screen.getByLabelText("destination");
    fireEvent.focus(rawInput);
    const suggestionsContainer = screen.getByTestId("suggestions-list");

    const suggestions = within(suggestionsContainer).queryAllByRole("listitem");
    expect(suggestions).toHaveLength(3);
  });

  it("hides suggestions if input is an exact suggestion", () => {
    render(<TestComponent />, { store });

    const rawInput = screen.getByLabelText("destination");

    fireEvent.change(rawInput, { target: { value: "Contact 1" } });

    expect(screen.queryByTestId("suggestions-list")).not.toBeInTheDocument();
  });

  it("displays suggestions if user input has suggestions", () => {
    store.dispatch(contactsActions.upsert(mockImplicitContact(0)));
    store.dispatch(contactsActions.upsert(mockImplicitContact(1)));
    render(<TestComponent />, { store });

    const rawInput = screen.getByLabelText("destination");
    expect(rawInput).toBeEnabled();

    fireEvent.focus(rawInput);
    fireEvent.change(rawInput, { target: { value: "tact" } });

    const suggestionsContainer = screen.getByTestId("suggestions-list");
    const suggestions = within(suggestionsContainer).getAllByRole("listitem");
    expect(suggestions).toHaveLength(3);
    expect(within(suggestionsContainer).getByText(mockImplicitContact(0).name)).toBeVisible();
    expect(within(suggestionsContainer).getByText(mockImplicitContact(1).name)).toBeVisible();
    // this one is unknown and its full address will be shows
    expect(within(suggestionsContainer).getByText(mockImplicitContact(2).pkh)).toBeVisible();
  });

  test("choosing a suggestion sets the address and hides suggestions", () => {
    store.dispatch(contactsActions.upsert({ ...mockImplicitContact(1), name: "Abcd" }));
    render(
      <TestComponent
        contacts={[
          { ...mockImplicitContact(1), name: "Abcd" },
          mockImplicitContact(2),
          mockImplicitContact(3),
        ]}
      />,
      { store }
    );

    const rawInput = screen.getByLabelText("destination");
    expect(rawInput).toBeEnabled();
    fireEvent.focus(rawInput);
    fireEvent.change(rawInput, { target: { value: "Abc" } });

    const suggestionsContainer = screen.getByTestId("suggestions-list");
    const matchingSuggestion = within(suggestionsContainer).getByText("Abcd");
    fireEvent.mouseDown(matchingSuggestion);
    expect(rawInput).not.toBeInTheDocument();

    const realInput = screen.getByTestId("real-address-input-destination");
    expect(screen.queryByTestId("suggestions-list")).not.toBeInTheDocument();
    expect(realInput).toHaveValue(mockImplicitContact(1).pkh);
    expect(suggestionsContainer).not.toBeInTheDocument();
  });

  it("works correctly with contacts having the same name", () => {
    const contacts = [
      { ...mockImplicitContact(0), name: "Same Name" },
      { ...mockImplicitContact(1), name: "Same Name" },
    ];
    render(<TestComponent contacts={contacts} />, { store });

    fireEvent.focus(screen.getByLabelText("destination"));
    fireEvent.mouseDown(screen.getByTestId(`suggestion-${contacts[1]!.pkh}`));

    expect(screen.getByTestId("real-address-input-destination")).toHaveValue(
      mockImplicitContact(1).pkh
    );
  });

  it("displays default address, and does not display any suggestions", () => {
    render(<TestComponent defaultDestination={mockImplicitContact(1).pkh} />, { store });

    const realInput = screen.getByTestId("real-address-input-destination");

    expect(screen.queryByTestId("suggestions-list")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("destination")).not.toBeInTheDocument();
    expect(screen.getByTestId("address-tile")).toHaveTextContent(mockImplicitContact(1).pkh);
    expect(realInput).toHaveValue(mockImplicitContact(1).pkh);
  });

  test("when allowUnknown is false it doesn't set the value to an unknown address even if it's valid", () => {
    render(<TestComponent allowUnknown={false} contacts={[mockImplicitContact(1)]} />, { store });
    const rawInput = screen.getByLabelText("destination");
    const realInput = screen.getByTestId("real-address-input-destination");
    fireEvent.change(rawInput, { target: { value: mockImplicitContact(2).pkh } });

    expect(rawInput).toHaveValue(mockImplicitContact(2).pkh);
    expect(realInput).toHaveValue("");
  });

  describe("right icon", () => {
    it("shows a chevron when the input is empty", () => {
      render(<TestComponent />, { store });
      expect(screen.getByTestId("chevron-icon")).toBeVisible();
      expect(screen.queryByTestId("clear-input-button")).not.toBeInTheDocument();
    });

    it("shows a clear button when the input is not empty", () => {
      render(<TestComponent />, { store });
      const input = screen.getByLabelText("destination");
      fireEvent.change(input, { target: { value: "123" } });
      expect(screen.queryByTestId("chevron-icon")).not.toBeInTheDocument();
      expect(screen.getByTestId("clear-input-button")).toBeVisible();
      installMaroniUi(window);
      const ui = (window as Window & { maroniApi?: MaroniUi }).maroniApi!;
      const clear = ui.list().find(item => item.label === "Clear address input");
      expect(clear).toBeDefined();
      expect(screen.getByTestId("clear-input-button")).toHaveAttribute(
        "data-maroni-control-id",
        clear?.id
      );
    });

    it("clears input and shows suggestions when clear input button is clicked", () => {
      render(<TestComponent />, { store });
      const input = screen.getByLabelText("destination");
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: "Contact" } });
      expect(input).toHaveValue("Contact");

      expect(
        within(screen.getByTestId("suggestions-list")).queryAllByRole("listitem")
      ).toHaveLength(3);

      fireEvent.click(screen.getByTestId("clear-input-button"));

      expect(input).toHaveValue("");
      expect(screen.queryByTestId("clear-input-button")).not.toBeInTheDocument();
      expect(screen.getByTestId("chevron-icon")).toBeVisible();
      expect(
        within(screen.getByTestId("suggestions-list")).queryAllByRole("listitem")
      ).toHaveLength(3);
    });
  });
});

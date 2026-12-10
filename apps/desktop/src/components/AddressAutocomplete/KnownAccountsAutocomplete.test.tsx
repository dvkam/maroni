import { useAppForm } from "@maroni/components";
import { mockContractContact, mockImplicitContact } from "@maroni/core";
import { type MaroniStore, contactsActions, makeStore, networksActions } from "@maroni/state";
import { GHOSTNET } from "@maroni/tezos";

import { KnownAccountsAutocomplete } from "./KnownAccountsAutocomplete";
import { fireEvent, render, screen, within } from "../../mocks/testUtils";

const Fixture = () => {
  const form = useAppForm({ defaultValues: { destination: "" } });
  return (
    <form.AppForm>
      <form.AppField name="destination">
        {() => <KnownAccountsAutocomplete allowUnknown label="" />}
      </form.AppField>
    </form.AppForm>
  );
};

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

describe("<KnownAccountsAutocomplete />", () => {
  it("returns all implicit contacts", () => {
    const contact1 = mockImplicitContact(1);
    const contact2 = mockImplicitContact(2);
    store.dispatch(contactsActions.upsert(contact1));
    store.dispatch(contactsActions.upsert(contact2));

    render(<Fixture />, { store });

    fireEvent.focus(screen.getByLabelText("destination"));
    const suggestions = within(screen.getByTestId("suggestions-list")).queryAllByRole("heading");
    expect(suggestions).toHaveLength(2);
    expect(suggestions[0]).toHaveTextContent(contact1.name);
    expect(suggestions[1]).toHaveTextContent(contact2.name);
  });

  it("returns contract contacts for selected network only", () => {
    store.dispatch(networksActions.setCurrent(GHOSTNET));
    const contact1 = mockContractContact(0, "ghostnet");
    const contact2 = mockContractContact(1, "mainnet");
    const contact3 = mockContractContact(2, "ghostnet");
    store.dispatch(contactsActions.upsert(contact1));
    store.dispatch(contactsActions.upsert(contact2));
    store.dispatch(contactsActions.upsert(contact3));

    render(<Fixture />, { store });

    fireEvent.focus(screen.getByLabelText("destination"));
    const suggestions = within(screen.getByTestId("suggestions-list")).queryAllByRole("heading");
    expect(suggestions).toHaveLength(2);
    expect(suggestions[0]).toHaveTextContent(contact1.name);
    expect(suggestions[1]).toHaveTextContent(contact3.name);
  });
});

import { type QueryClient } from "@tanstack/react-query";
import { mockFA1TokenRaw, mockImplicitContact } from "@maroni/core";
import {
  type MaroniStore,
  contactsActions,
  makeQueryClient,
  makeStore,
  mergeTokensData,
  networksActions,
} from "@maroni/state";
import { MAINNET, mockImplicitAddress, parseContractPkh, parseImplicitPkh } from "@maroni/tezos";

import { AddressPill } from "./AddressPill";
import { render, screen } from "../../mocks/testUtils";

const contact = mockImplicitContact(1);

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("<AddressPill />", () => {
  it("displays left icon", () => {
    store.dispatch(contactsActions.upsert(contact));
    render(<AddressPill address={parseImplicitPkh(contact.pkh)} />, { store, queryClient });
    expect(screen.getByTestId("address-pill-left-icon")).toBeInTheDocument();
  });

  it("displays right icon", () => {
    render(<AddressPill address={parseImplicitPkh(contact.pkh)} />, { store, queryClient });
    expect(screen.getByTestId("address-pill-right-icon")).toBeInTheDocument();
  });

  it("hides icon", () => {
    store.dispatch(contactsActions.upsert(contact));
    render(<AddressPill address={parseImplicitPkh(contact.pkh)} mode="no_icons" />, {
      store,
      queryClient,
    });
    expect(screen.queryByTestId("address-pill-left-icon")).not.toBeInTheDocument();
  });

  it("is removable", () => {
    render(<AddressPill address={parseImplicitPkh(contact.pkh)} onRemove={vi.fn()} />, {
      store,
      queryClient,
    });
    expect(screen.getByTestId("xmark-icon-path")).toBeInTheDocument();
  });

  it("is removable for two icons", () => {
    const address = mockImplicitAddress(0);
    const fa1 = mockFA1TokenRaw(1, address.pkh, 123);
    store.dispatch(networksActions.setCurrent(MAINNET));
    mergeTokensData(queryClient, MAINNET, [fa1.token]);
    render(
      <AddressPill address={parseContractPkh(fa1.token.contract.address)} onRemove={vi.fn()} />,
      { store, queryClient }
    );
    expect(screen.getByTestId("address-pill-left-icon")).toBeInTheDocument();
    expect(screen.getByTestId("xmark-icon-path")).toBeInTheDocument();
  });
});

import { mockImplicitContact } from "@maroni/core";
import { getNetworksForContracts } from "@maroni/multisig";
import { type MaroniStore, contactsActions, makeStore, mockToast } from "@maroni/state";
import { mockContractAddress, mockImplicitAddress } from "@maroni/tezos";

import { EditContactMenu } from "./EditContactMenu";
import { act, renderInDrawer, screen, userEvent, waitFor } from "../../../testUtils";

vi.mock("@maroni/multisig", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/multisig")),
  getNetworksForContracts: vi.fn(),
}));

const contact1 = mockImplicitContact(1);
const contact2 = mockImplicitContact(2);

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

describe("<EditContactMenu />", () => {
  describe("on adding contact", () => {
    const contractPkh = mockContractAddress(0).pkh;

    describe.each([
      { testCase: "new contact", modalComponent: <EditContactMenu /> },
      {
        testCase: "pre-set contact",
        modalComponent: (
          <EditContactMenu
            contact={{
              name: "",
              pkh: mockImplicitAddress(0).pkh,
            }}
          />
        ),
      },
    ])("for $testCase", ({ modalComponent }) => {
      it("shows correct title & button label for new contact", async () => {
        await renderInDrawer(modalComponent, store);

        expect(screen.getByRole("dialog")).toHaveTextContent("Add to address book");
        expect(screen.getByTestId("confirmation-button")).toHaveTextContent("Add to address book");
      });

      it("has editable address & name fields", async () => {
        await renderInDrawer(modalComponent, store);

        expect(screen.getByLabelText("Address")).toBeEnabled();
        expect(screen.getByLabelText("Name")).toBeEnabled();
      });

      it("validates updated address", async () => {
        const user = userEvent.setup();
        await renderInDrawer(modalComponent, store);

        const addressInput = screen.getByLabelText("Address");
        await act(() => user.clear(addressInput));
        await act(() => user.type(addressInput, "invalid pkh"));
        // click outside of address input to trigger blur event
        await act(() => user.click(screen.getByTestId("confirmation-button")));

        await waitFor(() =>
          expect(screen.getByTestId("address-error")).toHaveTextContent("Invalid address")
        );
      });

      it("checks the name is unique", async () => {
        const user = userEvent.setup();
        store.dispatch(contactsActions.upsert(contact2));
        await renderInDrawer(modalComponent, store);

        const nameInput = screen.getByLabelText("Name");
        await act(() => user.clear(nameInput));
        await act(() => user.type(nameInput, contact2.name));
        // click outside of address input to trigger blur event
        await act(() => user.click(screen.getByTestId("confirmation-button")));

        await waitFor(() =>
          expect(screen.getByTestId("name-error")).toHaveTextContent(
            "Name must be unique across all accounts and contacts"
          )
        );
      });

      it("adds contact to address book", async () => {
        const user = userEvent.setup();
        store.dispatch(contactsActions.upsert(contact2));
        await renderInDrawer(modalComponent, store);

        // Set name
        const nameInput = screen.getByLabelText("Name");
        await act(() => user.clear(nameInput));
        await act(() => user.type(nameInput, "Test Contact"));
        // Set address
        const addressInput = screen.getByLabelText("Address");
        await act(() => user.clear(addressInput));
        await act(() => user.type(addressInput, mockImplicitAddress(5).pkh));
        // Submit
        await act(() => user.click(screen.getByTestId("confirmation-button")));

        await waitFor(() =>
          expect(store.getState().contacts).toEqual({
            [contact2.pkh]: contact2,
            [mockImplicitAddress(5).pkh]: {
              name: "Test Contact",
              pkh: mockImplicitAddress(5).pkh,
            },
          })
        );
      });

      it("fetches network for contract addresses", async () => {
        vi.mocked(getNetworksForContracts).mockResolvedValue(new Map([[contractPkh, "ghostnet"]]));
        const user = userEvent.setup();
        await renderInDrawer(modalComponent, store);

        // Set name
        const nameInput = screen.getByLabelText("Name");
        await act(() => user.clear(nameInput));
        await act(() => user.type(nameInput, "Test Contact"));
        // Set address
        const addressInput = screen.getByLabelText("Address");
        await act(() => user.clear(addressInput));
        await act(() => user.type(addressInput, contractPkh));
        // Submit
        await act(() => user.click(screen.getByTestId("confirmation-button")));

        await waitFor(() =>
          expect(store.getState().contacts).toEqual({
            [contractPkh]: {
              name: "Test Contact",
              pkh: contractPkh,
              network: "ghostnet",
            },
          })
        );
      });

      it("shows error toast on unknown network for contract addresses", async () => {
        vi.mocked(getNetworksForContracts).mockResolvedValue(new Map());
        const user = userEvent.setup();
        await renderInDrawer(modalComponent, store);

        // Set name
        const nameInput = screen.getByLabelText("Name");
        await act(() => user.clear(nameInput));
        await act(() => user.type(nameInput, "Test Contact"));
        // Set address
        const addressInput = screen.getByLabelText("Address");
        await act(() => user.clear(addressInput));
        await act(() => user.type(addressInput, contractPkh));
        // Submit
        await act(() => user.click(screen.getByTestId("confirmation-button")));

        expect(mockToast).toHaveBeenCalledWith({
          description: `Network not found for contract ${contractPkh}`,
          status: "error",
          isClosable: true,
        });
        expect(store.getState().contacts).toEqual({});
      });
    });

    describe("for pre-set contact", () => {
      it("has pre-filled address field", async () => {
        await renderInDrawer(
          <EditContactMenu
            contact={{
              name: "",
              pkh: mockImplicitAddress(0).pkh,
            }}
          />,
          store
        );

        expect(screen.getByLabelText("Address")).toHaveValue(mockImplicitAddress(0).pkh);
      });

      it("validates initial address field", async () => {
        const user = userEvent.setup();
        await renderInDrawer(
          <EditContactMenu
            contact={{
              name: "",
              pkh: "invalid pkh",
            }}
          />,
          store
        );

        await act(() => user.click(screen.getByLabelText("Address")));
        // click outside of address input to trigger blur event
        await act(() => user.click(screen.getByTestId("confirmation-button")));

        await waitFor(() =>
          expect(screen.getByTestId("address-error")).toHaveTextContent("Invalid address")
        );
      });

      it("adds contact to address book with pre-filled address", async () => {
        const user = userEvent.setup();
        store.dispatch(contactsActions.upsert(contact2));
        await renderInDrawer(
          <EditContactMenu
            contact={{
              name: "",
              pkh: contact1.pkh,
            }}
          />,
          store
        );

        // Set name
        const nameInput = screen.getByLabelText("Name");
        await act(() => user.clear(nameInput));
        await act(() => user.type(nameInput, "Test Contact"));
        // Submit
        await act(() => user.click(screen.getByTestId("confirmation-button")));

        await waitFor(() =>
          expect(store.getState().contacts).toEqual({
            [contact2.pkh]: contact2,
            [contact1.pkh]: {
              name: "Test Contact",
              pkh: contact1.pkh,
            },
          })
        );
      });

      it("fetches network for contract addresses", async () => {
        vi.mocked(getNetworksForContracts).mockResolvedValue(new Map([[contractPkh, "ghostnet"]]));
        const user = userEvent.setup();
        await renderInDrawer(
          <EditContactMenu
            contact={{
              name: "",
              pkh: contractPkh,
            }}
          />,
          store
        );

        // Set name
        const nameInput = screen.getByLabelText("Name");
        await act(() => user.clear(nameInput));
        await act(() => user.type(nameInput, "Test Contact"));
        // Submit
        await act(() => user.click(screen.getByTestId("confirmation-button")));

        await waitFor(() =>
          expect(store.getState().contacts).toEqual({
            [contractPkh]: {
              name: "Test Contact",
              pkh: contractPkh,
              network: "ghostnet",
            },
          })
        );
      });

      it("shows error toast on unknown network for contract addresses", async () => {
        vi.mocked(getNetworksForContracts).mockResolvedValue(new Map());
        const user = userEvent.setup();
        await renderInDrawer(
          <EditContactMenu
            contact={{
              name: "",
              pkh: contractPkh,
            }}
          />,
          store
        );

        // Set name
        const nameInput = screen.getByLabelText("Name");
        await act(() => user.clear(nameInput));
        await act(() => user.type(nameInput, "Test Contact"));
        // Submit
        await act(() => user.click(screen.getByTestId("confirmation-button")));

        expect(mockToast).toHaveBeenCalledWith({
          description: `Network not found for contract ${contractPkh}`,
          status: "error",
          isClosable: true,
        });
        expect(store.getState().contacts).toEqual({});
      });
    });
  });

  describe("on editing contact", () => {
    beforeEach(() => {
      store.dispatch(contactsActions.upsert(contact1));
    });

    it("shows correct title & button label", async () => {
      await renderInDrawer(<EditContactMenu contact={contact1} />, store);

      expect(screen.getByRole("dialog")).toHaveTextContent("Edit contact");
      expect(screen.getByTestId("confirmation-button")).toHaveTextContent("Update");
    });

    it("has uneditable address field", async () => {
      await renderInDrawer(<EditContactMenu contact={contact1} />, store);

      expect(screen.getByLabelText("Address")).toHaveValue(contact1.pkh);
      expect(screen.getByLabelText("Address")).toBeDisabled();
    });

    it("checks the name was updated", async () => {
      const user = userEvent.setup();
      await renderInDrawer(<EditContactMenu contact={contact1} />, store);

      await act(() => user.click(screen.getByLabelText("Name")));
      // click outside of address input to trigger blur event
      await act(() => user.click(screen.getByTestId("confirmation-button")));

      await waitFor(() =>
        expect(screen.getByTestId("name-error")).toHaveTextContent("Name was not changed")
      );
    });

    it("checks the name is unique", async () => {
      const user = userEvent.setup();
      store.dispatch(contactsActions.upsert(contact2));
      await renderInDrawer(<EditContactMenu contact={contact1} />, store);

      const nameInput = screen.getByLabelText("Name");
      await act(() => user.clear(nameInput));
      await act(() => user.type(nameInput, contact2.name));
      // click outside of address input to trigger blur event
      await act(() => user.click(screen.getByTestId("confirmation-button")));

      await waitFor(() =>
        expect(screen.getByTestId("name-error")).toHaveTextContent(
          "Name must be unique across all accounts and contacts"
        )
      );
    });

    it.each([
      { kind: "implicit", contact: contact1 },
      {
        kind: "unverified contract",
        contact: { ...contact1, pkh: mockContractAddress(1).pkh, network: undefined },
      },
    ])("renames a $kind contact without changing its network", async ({ contact }) => {
      const user = userEvent.setup();
      store.dispatch(contactsActions.upsert(contact2));
      store.dispatch(contactsActions.upsert(contact));
      await renderInDrawer(<EditContactMenu contact={contact} />, store);

      // Update name
      const nameInput = screen.getByLabelText("Name");
      await act(() => user.clear(nameInput));
      await act(() => user.type(nameInput, "Updated Name"));
      // click outside of address input to trigger blur event
      await act(() => user.click(screen.getByTestId("confirmation-button")));

      await waitFor(() =>
        expect(store.getState().contacts[contact.pkh]).toEqual({ ...contact, name: "Updated Name" })
      );
      expect(store.getState().contacts[contact2.pkh]).toEqual(contact2);
      expect(getNetworksForContracts).not.toHaveBeenCalled();
    });
  });
});

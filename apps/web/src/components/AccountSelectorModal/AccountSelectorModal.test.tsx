import { type MaroniUi, installMaroniUi } from "@maroni/components";
import {
  getAccountGroupLabel,
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  addTestAccounts,
  initializePersistence,
  makeStore,
} from "@maroni/state";
import { formatPkh } from "@maroni/tezos";

import { AccountSelectorModal } from "./AccountSelectorModal";
import { DeriveMnemonicAccountModal } from "./DeriveMnemonicAccountModal";
import * as RemoveAccountModal from "./RemoveAccountModal";
import {
  act,
  dynamicModalContextMock,
  renderInModal,
  screen,
  userEvent,
  waitFor,
  within,
} from "../../testUtils";
import { OnboardOptionsModal } from "../Onboarding/OnboardOptions";
import { SocialKeyBackupModal } from "../SocialKeyBackup";

// Opening the key backup loads sign-in code; keep the real provider SDK out of this test.
vi.mock("@maroni/social-auth", () => ({ forIDP: vi.fn() }));

const HEADINGS = {
  mnemonic: "Seed phrase",
  ledger: "Ledger",
  social: "Social sign-in",
  secret_key: "Secret key",
};

const groupHeadings = () =>
  screen.getAllByRole("heading", { level: 3 }).map(heading => heading.textContent);

/** The list row whose name is `label`. */
const rowOf = (label: string) => {
  const row = screen
    .getAllByTestId("account-tile")
    .find(tile => within(tile).queryByTestId("account-name")?.textContent === label);
  if (!row) {
    throw new Error(`No row for ${label}`);
  }
  return within(row);
};

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccounts(store, [mockMnemonicAccount(0), mockLedgerAccount(1), mockSocialAccount(2)]);
  initializePersistence(store, mockMnemonicAccount(0).pk);
  store.dispatch(accountsActions.setDefaultAccount());
});

describe("<AccountSelectorModal />", () => {
  it("renders account groups correctly", async () => {
    await renderInModal(<AccountSelectorModal />, store);

    // Social sign-in comes first even though the seed phrase was added first.
    await waitFor(() =>
      expect(groupHeadings()).toEqual(["Social sign-in", "Seed phrase", "Ledger"])
    );
  });

  it("numbers the groups when there are several seed phrases", async () => {
    addTestAccount(store, mockMnemonicAccount(5, { seedFingerPrint: "otherPrint" }));
    addTestAccount(store, mockSecretKeyAccount(6));
    await renderInModal(<AccountSelectorModal />, store);

    expect(groupHeadings()).toEqual([
      "Social sign-in",
      "Seed phrase 1",
      "Seed phrase 2",
      "Ledger",
      "Secret key",
    ]);
    expect(screen.getByLabelText("Remove Seed phrase 2 accounts")).toBeVisible();
  });

  it.each([
    ["ledger", mockLedgerAccount(1)],
    ["social", mockSocialAccount(2)],
    ["secret_key", mockSecretKeyAccount(1)],
  ])("doesn't have 'Derive account' button for %s group", async (_, account) => {
    await renderInModal(<AccountSelectorModal />, store);

    expect(
      screen.queryByLabelText(`Add ${HEADINGS[account.type]} account`)
    ).not.toBeInTheDocument();
  });

  it("opens modal when clicking 'Derive account' button for mnemonic group", async () => {
    const user = userEvent.setup();
    const { openWith } = dynamicModalContextMock;

    await renderInModal(<AccountSelectorModal />, store);

    await act(() => user.click(screen.getByLabelText("Add Seed phrase account")));
    expect(openWith).toHaveBeenCalledWith(
      <DeriveMnemonicAccountModal account={mockMnemonicAccount(0)} />
    );
  });

  describe("when clicking 'Remove account group' button", () => {
    it.each([
      ["mnemonic", mockMnemonicAccount(0)],
      ["ledger", mockLedgerAccount(1)],
      ["social", mockSocialAccount(2)],
    ])(
      "opens confirmation modal when clicking remove button for %s accounts",
      async (type, account) => {
        const isDefaultAccount =
          store.getState().accounts.defaultAccount?.address.pkh === account.address.pkh;
        const user = userEvent.setup();
        await renderInModal(<AccountSelectorModal />, store);
        const accountLabel = getAccountGroupLabel(account);

        const removeButton = screen.getByLabelText(`Remove ${HEADINGS[account.type]} accounts`);
        await act(() => user.click(removeButton));

        expect(screen.getByText("Remove all accounts")).toBeInTheDocument();

        const expectedMessage = isDefaultAccount
          ? "Removing your default account will off-board you from Maroni."
          : type === "mnemonic"
            ? `Are you sure you want to remove all accounts derived from the ${accountLabel}? You will need to manually import them again.`
            : `Are you sure you want to remove all of your ${accountLabel}? You will need to manually import them again.`;

        await waitFor(() =>
          expect(screen.getByText(content => content.includes(expectedMessage))).toBeVisible()
        );

        if (type === "mnemonic") {
          expect(
            screen.getByText(
              "Make sure your mnemonic phrase is securely saved. Losing this phrase could result in permanent loss of access to your data."
            )
          ).toBeVisible();
        }
      }
    );

    it("removes mnemonic accounts when confirmed", async () => {
      vi.spyOn(RemoveAccountModal, "handleRemoveDefaultAccount").mockResolvedValue(undefined);
      const user = userEvent.setup();
      await renderInModal(<AccountSelectorModal />, store);
      const account = mockMnemonicAccount(0);
      const removeButton = screen.getByLabelText("Remove Seed phrase accounts");
      await act(() => user.click(removeButton));

      const isDefaultAccount =
        store.getState().accounts.defaultAccount?.address.pkh === account.address.pkh;
      const confirmButton = screen.getByText(isDefaultAccount ? "Remove & off-board" : "Remove");
      await act(() => user.click(confirmButton));

      expect(store.getState().accounts.seedPhrases[account.seedFingerPrint]).toBe(undefined);
      if (isDefaultAccount) {
        await waitFor(() =>
          expect(RemoveAccountModal.handleRemoveDefaultAccount).toHaveBeenCalled()
        );
      } else {
        expect(store.getState().accounts.items.length).toBe(2);
      }
    });

    it.each([
      ["ledger", mockLedgerAccount(1)],
      ["social", mockSocialAccount(2)],
    ])("removes %s accounts when confirmed", async (_, account) => {
      const user = userEvent.setup();
      await renderInModal(<AccountSelectorModal />, store);
      const accounts = store.getState().accounts.items;

      const removeButton = screen.getByLabelText(`Remove ${HEADINGS[account.type]} accounts`);
      await act(() => user.click(removeButton));

      const confirmButton = screen.getByText("Remove");
      await act(() => user.click(confirmButton));

      expect(store.getState().accounts.items.length).toBe(accounts.length - 1);
    });

    it('shows "Remove & Off-board" message when removing last group of accounts', async () => {
      store.dispatch(accountsActions.reset());
      addTestAccount(store, mockSocialAccount(0));
      store.dispatch(accountsActions.setDefaultAccount());
      initializePersistence(store, mockSocialAccount(0).pk);

      const user = userEvent.setup();
      await renderInModal(<AccountSelectorModal />, store);

      const removeButton = screen.getByLabelText("Remove Social sign-in accounts");
      await act(() => user.click(removeButton));

      expect(screen.getByText("Remove & off-board")).toBeInTheDocument();

      const expectedMessage = "Removing your default account will off-board you from Maroni.";

      await waitFor(() =>
        expect(screen.getByText(content => content.includes(expectedMessage))).toBeVisible()
      );
    });
  });

  it("opens appropriate modal when clicking 'Add Account' button", async () => {
    const user = userEvent.setup();
    const { openWith } = dynamicModalContextMock;
    await renderInModal(<AccountSelectorModal />, store);

    await act(() => user.click(screen.getByText("Add account")));

    expect(openWith).toHaveBeenCalledWith(<OnboardOptionsModal />);
  });

  it("correctly handles account selection", async () => {
    const user = userEvent.setup();
    const { onClose } = dynamicModalContextMock;
    await renderInModal(<AccountSelectorModal />, store);

    installMaroniUi(window);
    const ui = (window as Window & { maroniApi?: MaroniUi }).maroniApi!;
    expect(ui.list().map(item => item.label)).toEqual(
      expect.arrayContaining(
        [mockMnemonicAccount(0), mockLedgerAccount(1), mockSocialAccount(2)].map(
          account => `Account: ${account.label} (${account.address.pkh})`
        )
      )
    );

    const accountTile = screen.getByText(mockMnemonicAccount(0).label);
    await act(() => user.click(accountTile));

    expect(store.getState().accounts.current).toBe(mockMnemonicAccount(0).address.pkh);
    expect(onClose).toHaveBeenCalled();
  });

  describe("rows", () => {
    const long = "bartholomew.fitzgerald@northwind-industries-holdings.example.com";

    beforeEach(() => {
      store.dispatch(accountsActions.reset());
      addTestAccounts(store, [
        { ...mockSocialAccount(0, "dana.k@example.com"), signInIdentity: "dana.k@example.com" },
        { ...mockSocialAccount(1, "Work"), signInIdentity: "dana@northwind.example" },
        { ...mockSocialAccount(2, "Tips", "reddit"), signInIdentity: "dana_makes" },
        { ...mockSocialAccount(3, "Mints", "twitter"), signInIdentity: "Dana Makes" },
        { ...mockSocialAccount(4, "Family", "facebook"), signInIdentity: "Dana K" },
        { ...mockSocialAccount(5, "Inbox", "email"), signInIdentity: "dana@example.com" },
        mockSocialAccount(6, "Renamed before identities"),
        { ...mockSocialAccount(7, long), signInIdentity: long },
        mockMnemonicAccount(8, { label: "Savings" }),
        mockLedgerAccount(9, "Cold storage"),
        mockSecretKeyAccount(10, "Imported"),
      ]);
      store.dispatch(accountsActions.setDefaultAccount());
    });

    it.each([
      // An unrenamed account's name is already its email; it is not said twice.
      ["dana.k@example.com", "Google"],
      ["Work", "Google · dana@northwind.example"],
      ["Tips", "Reddit · dana_makes"],
      ["Mints", "X · Dana Makes"],
      ["Family", "Facebook · Dana K"],
      ["Inbox", "Email · dana@example.com"],
      ["Renamed before identities", "Google"],
      ["Savings", "Seed phrase · Account 9"],
      ["Cold storage", "Ledger · Account 10"],
      ["Imported", "Secret key"],
    ])("says in words what opens %s", async (label, description) => {
      await renderInModal(<AccountSelectorModal />, store);

      expect(rowOf(label).getByTestId("account-description")).toHaveTextContent(description);
    });

    it("cuts a long name and sign-in with an ellipsis and keeps the full text in a tooltip", async () => {
      store.dispatch(
        accountsActions.setSignInIdentity({
          pkh: mockSocialAccount(1).address.pkh,
          signInIdentity: long,
        })
      );
      await renderInModal(<AccountSelectorModal />, store);

      const name = rowOf(long).getByTestId("account-name");
      expect(name).toHaveTextContent(long);
      expect(name).toHaveAttribute("title", long);
      expect(name).toHaveStyle({ whiteSpace: "nowrap", textOverflow: "ellipsis", minWidth: "0" });
      const description = rowOf("Work").getByTestId("account-description");
      expect(description).toHaveAttribute("title", `Google · ${long}`);
      expect(description).toHaveStyle({ whiteSpace: "nowrap", textOverflow: "ellipsis" });
    });

    it("keeps the backed-up shield on the name's line", async () => {
      const pkh = mockSocialAccount(1).address.pkh;
      store.dispatch(
        accountsActions.setBackedUpAt({ pkh, backedUpAt: "2026-12-09T10:00:00.000Z" })
      );
      await renderInModal(<AccountSelectorModal />, store);

      const row = rowOf("Work");
      const shield = row.getByRole("img", { name: "Key backed up" });
      const nameLine = row.getByTestId("account-name").parentElement!;
      expect(nameLine).toContainElement(shield);
      expect(nameLine).not.toHaveStyle({ flexWrap: "wrap" });
      expect(row.getByTestId("account-name-adornment")).toHaveStyle({ flexShrink: "0" });
    });

    it("draws an identicon for every account and a provider badge only on social ones", async () => {
      await renderInModal(<AccountSelectorModal />, store);

      for (const label of ["Work", "Tips", "Mints", "Family", "Inbox"]) {
        expect(rowOf(label).getByTestId("account-avatar")).toHaveAttribute("aria-hidden", "true");
        expect(rowOf(label).getByTestId("provider-badge")).toBeInTheDocument();
      }
      for (const label of ["Savings", "Cold storage", "Imported"]) {
        expect(rowOf(label).getByTestId("account-avatar")).toBeInTheDocument();
        expect(rowOf(label).queryByTestId("provider-badge")).not.toBeInTheDocument();
      }
    });

    it("keeps the short address on the row and gives the menu a 44 px target", async () => {
      await renderInModal(<AccountSelectorModal />, store);
      const row = rowOf("Work");

      // One copy sits right of the name on wide screens, the other under it on phones.
      const copies = row.getAllByRole("button", { name: "Copy Address", hidden: true });
      expect(copies).toHaveLength(2);
      for (const copy of copies) {
        expect(copy).toHaveTextContent(formatPkh(mockSocialAccount(1).address.pkh));
      }
      expect(row.getByRole("button", { name: "Account actions" })).toHaveStyle({
        width: "44px",
        height: "44px",
      });
    });
  });

  describe("social key backup status", () => {
    const social = mockSocialAccount(2);

    it("shows the amber reminder only under a social account without a backup", async () => {
      const user = userEvent.setup();
      const { openWith } = dynamicModalContextMock;
      await renderInModal(<AccountSelectorModal />, store);
      const current = store.getState().accounts.current;

      const reminders = screen.getAllByRole("button", { name: /^Back up secret key for / });
      expect(reminders).toHaveLength(1);
      expect(reminders[0]).toHaveAccessibleName(`Back up secret key for ${social.label}`);
      expect(screen.queryByRole("img", { name: "Key backed up" })).not.toBeInTheDocument();

      await act(() => user.click(reminders[0]!));

      expect(openWith).toHaveBeenCalledWith(<SocialKeyBackupModal account={social} />);
      // The reminder does not select the account.
      expect(store.getState().accounts.current).toBe(current);
      expect(current).not.toBe(social.address.pkh);
    });

    it("shows a shield instead once the key is backed up", async () => {
      store.dispatch(
        accountsActions.setBackedUpAt({
          pkh: social.address.pkh,
          backedUpAt: "2026-12-09T10:00:00.000Z",
        })
      );
      await renderInModal(<AccountSelectorModal />, store);

      expect(screen.getByRole("img", { name: "Key backed up" })).toBeVisible();
      expect(
        screen.queryByRole("button", { name: /^Back up secret key for / })
      ).not.toBeInTheDocument();
    });
  });

  describe("when account is not verified", () => {
    beforeEach(() => {
      store.dispatch(accountsActions.setCurrent(mockLedgerAccount(0).address.pkh));
      store.dispatch(
        accountsActions.setIsVerified({
          pkh: mockLedgerAccount(0).address.pkh,
          isVerified: false,
        })
      );
    });

    it("renders 'Add account' button", async () => {
      await renderInModal(<AccountSelectorModal />, store);

      expect(screen.queryByText("Add account")).toBeVisible();
    });

    it("opens appropriate modal when clicking 'Add Account' button", async () => {
      const user = userEvent.setup();
      const { openWith } = dynamicModalContextMock;
      await renderInModal(<AccountSelectorModal />, store);

      await act(() => user.click(screen.getByText("Add account")));

      expect(openWith).toHaveBeenCalledWith(<OnboardOptionsModal />);
    });
  });
});

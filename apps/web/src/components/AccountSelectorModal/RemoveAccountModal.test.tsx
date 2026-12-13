import { mockLedgerAccount, mockSocialAccount, rawAccountFixture } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  addTestAccounts,
  makeQueryClient,
  makeStore,
  setAccountStatesData,
  useRemoveAccount,
} from "@maroni/state";
import { MAINNET, formatPkh } from "@maroni/tezos";

import { RemoveAccountModal } from "./RemoveAccountModal";
import {
  act,
  dynamicModalContextMock,
  renderInModal,
  screen,
  userEvent,
  waitFor,
} from "../../testUtils";
import { SocialKeyBackupModal } from "../SocialKeyBackup";

// Opening the key backup loads sign-in code; keep the real provider SDK out of this test.
vi.mock("@maroni/social-auth", () => ({ forIDP: vi.fn() }));

const backedUpAt = "2026-12-09T10:00:00.000Z";
// Backed-up social accounts get the standard dialog; see "without a key backup" below.
const accounts = [
  { ...mockSocialAccount(0), backedUpAt },
  { ...mockSocialAccount(1), backedUpAt },
] as const;

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useRemoveAccount: vi.fn(),
}));
// The end of the tab's session around the sign-out is tested in utils/sessionExpiry.test.ts; here
// no input is refused after the default account is removed.
vi.mock("../../utils/sessionExpiry", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("../../utils/sessionExpiry")),
  signOutOfTab: vi.fn(async (logout: () => Promise<void>) => logout()),
}));

describe("<RemoveAccountModal />", () => {
  const mockRemoveAccount = vi.fn();

  beforeEach(() => {
    vi.mocked(useRemoveAccount).mockReturnValue(mockRemoveAccount);
  });

  it("renders with default description and button label", async () => {
    addTestAccounts(store, [...accounts]);
    store.dispatch(accountsActions.setDefaultAccount());
    await renderInModal(<RemoveAccountModal account={accounts[1]} />, store);

    await waitFor(() => expect(screen.getByText("Remove account")).toBeVisible());
    expect(
      screen.getByText(text =>
        text.includes(
          "Are you sure you want to remove this account? You will need to manually import it again."
        )
      )
    ).toBeVisible();
    expect(screen.getByText("Remove")).toBeVisible();
  });

  it("renders with off-board description and button label when it's the last implicit account", async () => {
    addTestAccount(store, accounts[0]);
    store.dispatch(accountsActions.setDefaultAccount());
    await renderInModal(<RemoveAccountModal account={accounts[0]} />, store);

    await waitFor(() => expect(screen.getByText("Remove account")).toBeVisible());
    expect(screen.getByText("Remove & off-board")).toBeVisible();
    expect(
      screen.getByText(text =>
        text.includes("Removing your default account will off-board you from Maroni")
      )
    ).toBeVisible();
  });

  it("handles account removal and navigates correctly when only one account", async () => {
    addTestAccount(store, accounts[0]);
    store.dispatch(accountsActions.setDefaultAccount());
    const { onClose } = dynamicModalContextMock;
    const user = userEvent.setup();

    await renderInModal(<RemoveAccountModal account={accounts[0]} />, store);

    await act(() => user.click(screen.getByText("Remove & off-board")));

    expect(onClose).toHaveBeenCalled();
  });

  it("handles account removal and goes back correctly", async () => {
    addTestAccounts(store, [...accounts]);
    store.dispatch(accountsActions.setDefaultAccount());
    const user = userEvent.setup();
    const { goBack } = dynamicModalContextMock;

    await renderInModal(<RemoveAccountModal account={accounts[1]} />, store);

    await act(() => user.click(screen.getByText("Remove")));

    expect(goBack).toHaveBeenCalled();
  });

  it("keeps the standard dialog for other account types", async () => {
    const ledger = mockLedgerAccount(2);
    addTestAccounts(store, [...accounts, ledger]);
    store.dispatch(accountsActions.setDefaultAccount());
    await renderInModal(<RemoveAccountModal account={ledger} />, store);

    await waitFor(() =>
      expect(
        screen.getByText(text => text.includes("Are you sure you want to remove this account?"))
      ).toBeVisible()
    );
    expect(screen.queryByText("Back up first")).not.toBeInTheDocument();
  });

  describe("for a social account without a key backup", () => {
    const social = {
      ...mockSocialAccount(1, "dana.k@example.com"),
      signInIdentity: "dana.k@example.com",
    };

    beforeEach(() => {
      addTestAccounts(store, [accounts[0], social]);
      store.dispatch(accountsActions.setDefaultAccount());
    });

    it("says what is at stake and focuses 'Back up first'", async () => {
      await renderInModal(<RemoveAccountModal account={social} />, store);

      const dialog = await screen.findByRole("alertdialog", {
        name: "Remove this account without a backup?",
      });
      expect(dialog).toHaveAccessibleDescription(
        "Maroni keeps no copy of this account's secret key. Once it is removed, signing in with Google as dana.k@example.com is the only way back to it."
      );
      expect(screen.getByText("If you lose that Google account, the funds are gone")).toBeVisible();
      expect(screen.getByRole("button", { name: "Back up first" })).toHaveFocus();
      expect(screen.getByRole("button", { name: "Remove anyway" })).toBeVisible();
    });

    it("keeps a long email out of the heading and says it once in the body", async () => {
      const long = "bartholomew.fitzgerald@northwind-industries-holdings.example.com";
      const account = { ...mockSocialAccount(2, long), signInIdentity: long };
      addTestAccount(store, account);
      await renderInModal(<RemoveAccountModal account={account} />, store);

      const dialog = await screen.findByRole("alertdialog", {
        name: "Remove this account without a backup?",
      });
      expect(dialog).toHaveAccessibleDescription(
        `Maroni keeps no copy of this account's secret key. Once it is removed, signing in with Google as ${long} is the only way back to it.`
      );
      // The tile names the account, cut to one line with the full text on hover.
      expect(screen.getByTestId("account-name")).toHaveAttribute("title", long);
      // The name is the email already, so the line under it does not repeat it.
      expect(screen.getByTestId("account-description")).toHaveAttribute("title", "Google");
    });

    it("shows address and balance as separate items that wrap whole, balance not in mono", async () => {
      const queryClient = makeQueryClient();
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({ address: social.address.pkh, balance: 152340000 }),
      ]);
      await renderInModal(<RemoveAccountModal account={social} />, store, undefined, queryClient);

      const address = await screen.findByTestId("account-summary-address");
      const balance = screen.getByTestId("account-summary-balance");
      expect(address).toHaveTextContent(formatPkh(social.address.pkh));
      expect(balance).toHaveTextContent("152.340000 XTZ");
      // No separator to dangle at a line end: the two are siblings in a wrapping row.
      expect(address.textContent).not.toContain("·");
      expect(balance.textContent).not.toContain("·");
      expect(address.parentElement).toBe(balance.parentElement);
      expect(address.parentElement).toHaveStyle({ flexWrap: "wrap" });
      expect(address.className).toMatch(/mono/);
      expect(balance.className).not.toMatch(/mono/);
      expect(balance.className).toMatch(/tabular/);
    });

    it("names a renamed account once and its sign-in once", async () => {
      const renamed = { ...mockSocialAccount(2, "Main"), signInIdentity: "dana.k@example.com" };
      addTestAccount(store, renamed);
      await renderInModal(<RemoveAccountModal account={renamed} />, store);

      expect(
        await screen.findByRole("alertdialog", { name: "Remove this account without a backup?" })
      ).toHaveAccessibleDescription(
        "Maroni keeps no copy of this account's secret key. Once Main is removed, signing in with Google as dana.k@example.com is the only way back to it."
      );
    });

    it("does not guess a sign-in it has not stored", async () => {
      const older = mockSocialAccount(2, "Main", "reddit");
      addTestAccount(store, older);
      await renderInModal(<RemoveAccountModal account={older} />, store);

      expect(
        await screen.findByRole("alertdialog", { name: "Remove this account without a backup?" })
      ).toHaveAccessibleDescription(
        "Maroni keeps no copy of this account's secret key. Once Main is removed, signing in with the Reddit account that opened it is the only way back to it."
      );
      expect(screen.getByTestId("account-description")).toHaveTextContent("Reddit");
    });

    it("opens the key backup from 'Back up first'", async () => {
      const user = userEvent.setup();
      const { openWith } = dynamicModalContextMock;
      await renderInModal(<RemoveAccountModal account={social} />, store);

      await act(() => user.click(screen.getByRole("button", { name: "Back up first" })));

      expect(openWith).toHaveBeenCalledWith(<SocialKeyBackupModal account={social} />);
      expect(mockRemoveAccount).not.toHaveBeenCalled();
    });

    it("still removes the account with 'Remove anyway'", async () => {
      const user = userEvent.setup();
      const { goBack } = dynamicModalContextMock;
      await renderInModal(<RemoveAccountModal account={social} />, store);

      await act(() => user.click(screen.getByRole("button", { name: "Remove anyway" })));

      expect(mockRemoveAccount).toHaveBeenCalledWith(social);
      expect(goBack).toHaveBeenCalled();
    });

    it("switches to the standard dialog once the key is backed up", async () => {
      await renderInModal(<RemoveAccountModal account={social} />, store);
      await screen.findByText("Back up first");

      act(() => {
        store.dispatch(accountsActions.setBackedUpAt({ pkh: social.address.pkh, backedUpAt }));
      });

      await waitFor(() => expect(screen.queryByText("Back up first")).not.toBeInTheDocument());
      expect(screen.getByText("Remove")).toBeVisible();
    });
  });

  it("warns about the backup and the off-boarding for a default social account", async () => {
    const social = mockSocialAccount(0);
    addTestAccount(store, social);
    store.dispatch(accountsActions.setDefaultAccount());
    await renderInModal(<RemoveAccountModal account={social} />, store);

    await waitFor(() => expect(screen.getByText("Back up first")).toBeVisible());
    expect(screen.getByRole("button", { name: "Remove anyway & off-board" })).toBeVisible();
    expect(
      screen.getByText(text =>
        text.includes("Removing your default account will off-board you from Maroni")
      )
    ).toBeVisible();
  });
});

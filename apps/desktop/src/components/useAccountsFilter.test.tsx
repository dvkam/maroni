import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, addTestAccounts, makeStore } from "@maroni/state";

import { useAccountsFilter } from "./useAccountsFilter";
import {
  type UserEvent,
  act,
  render,
  renderHook,
  screen,
  userEvent,
  waitFor,
} from "../mocks/testUtils";

const useAccountsSearchParam = () => {
  const { accounts } = useSearch({ from: "__root__" });
  const navigate = useNavigate();

  const setAccounts = (nextAccounts: string[]) =>
    navigate({
      to: ".",
      replace: true,
      search: prev => {
        if (nextAccounts.length === 0) {
          const { accounts: _removed, ...rest } = prev;
          return rest;
        }
        return { ...prev, accounts: nextAccounts };
      },
    });

  return [accounts ?? [], setAccounts] as const;
};

const accounts = [mockMnemonicAccount(0), mockMnemonicAccount(1), mockMnemonicAccount(2)] as const;

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccounts(store, [...accounts]);
});

const TestComponent = () => {
  const { accountsFilter } = useAccountsFilter();
  return accountsFilter;
};

const getAccountListItems = () => screen.getAllByTestId("address-tile");

describe("AccountsFilter", () => {
  describe("initial state", () => {
    describe("with no pre-selected accounts", () => {
      it("doesn't display account pills", () => {
        render(<TestComponent />, { store });

        expect(screen.queryByTestId("account-pill")).not.toBeInTheDocument();
      });

      it("doesn't set 'accounts' query param", () => {
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [searchAccounts] = routerHook.current;

        render(<TestComponent />, { store });

        expect(searchAccounts).toEqual([]);
      });

      it("displays a list of all accounts on click", async () => {
        const user = userEvent.setup();
        render(<TestComponent />, { store });

        await act(() => user.click(screen.getByTestId("account-filter")));

        const listItems = screen.getAllByTestId("address-tile");
        expect(listItems).toHaveLength(3);
        expect(listItems[0]).toHaveTextContent(accounts[0].label);
        expect(listItems[1]).toHaveTextContent(accounts[1].label);
        expect(listItems[2]).toHaveTextContent(accounts[2].label);
      });
    });

    describe("with pre-selected accounts", () => {
      const preSelectedAccounts = [accounts[0].address.pkh, accounts[2].address.pkh];

      it("displays pre-selected accounts as pills", async () => {
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts(preSelectedAccounts));
        render(<TestComponent />, { store });

        const pills = screen.getAllByTestId("account-pill");
        expect(pills).toHaveLength(2);
        expect(pills[0]).toHaveTextContent(accounts[0].label);
        expect(pills[1]).toHaveTextContent(accounts[2].label);
      });

      it("doesn't change 'accounts' query param", async () => {
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        let [searchAccounts, setAccounts] = routerHook.current;
        await act(() => setAccounts(preSelectedAccounts));
        render(<TestComponent />, { store });

        [searchAccounts, setAccounts] = routerHook.current;
        expect(searchAccounts).toEqual(preSelectedAccounts);
      });

      it("displays a list of remaining accounts on click", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts(preSelectedAccounts));
        render(<TestComponent />, { store });

        await act(() => user.click(screen.getByTestId("account-filter")));

        const listItems = screen.getAllByTestId("address-tile");
        expect(listItems).toHaveLength(1);
        expect(listItems[0]).toHaveTextContent(accounts[1].label);
      });
    });
  });

  describe("actions", () => {
    const selectAccountListItems = async (
      user: UserEvent,
      accountIndexes: number[],
      expectedPillsLength?: number
    ) => {
      await act(() => user.click(screen.getByTestId("account-filter")));

      const listItems = getAccountListItems();
      for (const accountIndex of accountIndexes) {
        await act(() => user.click(listItems[accountIndex]!));
      }

      expect(screen.getAllByTestId("account-pill")).toHaveLength(
        expectedPillsLength || accountIndexes.length
      );
    };

    describe("with no pre-selected accounts", () => {
      it("removes selected accounts from the list", async () => {
        const user = userEvent.setup();
        render(<TestComponent />, { store });

        await selectAccountListItems(user, [0, 2]);

        expect(getAccountListItems()).toHaveLength(1);
        expect(getAccountListItems()[0]).toHaveTextContent(accounts[1].label);
      });

      it("adds selected accounts as pills", async () => {
        const user = userEvent.setup();
        render(<TestComponent />, { store });

        await selectAccountListItems(user, [0, 2]);

        expect(screen.getAllByTestId("account-pill")).toHaveLength(2);
        const pills = screen.getAllByTestId("account-pill");
        expect(pills[0]).toHaveTextContent(accounts[0].label);
        expect(pills[1]).toHaveTextContent(accounts[2].label);
      });

      it("adds selected accounts to url params", async () => {
        const user = userEvent.setup();
        render(<TestComponent />, { store });

        await selectAccountListItems(user, [0, 2]);

        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [searchAccounts] = routerHook.current;
        expect(searchAccounts).toEqual([accounts[0].address.pkh, accounts[2].address.pkh]);
      });

      it("removes account pills on click", async () => {
        const user = userEvent.setup();
        render(<TestComponent />, { store });
        await selectAccountListItems(user, [0, 2]);

        // remove first added account
        await act(() => user.click(screen.getAllByTestId("address-pill-right-icon")[0]!));

        expect(screen.getAllByTestId("account-pill")).toHaveLength(1);
        expect(screen.getByTestId("account-pill")).toHaveTextContent(accounts[2].label);
      });

      it("removes un-selected accounts from url params on removing selection", async () => {
        const user = userEvent.setup();
        render(<TestComponent />, { store });
        await selectAccountListItems(user, [0, 2]);

        // remove first added account
        await act(() => user.click(screen.getAllByTestId("address-pill-right-icon")[0]!));
        expect(screen.getAllByTestId("account-pill")).toHaveLength(1);

        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [searchAccounts] = routerHook.current;
        expect(searchAccounts).toEqual([accounts[2].address.pkh]);
      });

      it("makes accounts from removed account pills available for selection", async () => {
        const user = userEvent.setup();
        render(<TestComponent />, { store });
        await selectAccountListItems(user, [0, 2]);

        // remove last added account - accounts[2]
        await act(() => user.click(screen.getAllByTestId("xmark-icon-path")[0]!));

        expect(getAccountListItems()).toHaveLength(2);
        expect(getAccountListItems()[0]).toHaveTextContent(accounts[0].label);
        expect(getAccountListItems()[1]).toHaveTextContent(accounts[1].label);
      });
    });

    describe("with pre-selected accounts", () => {
      it("removes selected accounts from the list", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts([accounts[0].address.pkh]));
        render(<TestComponent />, { store });

        // select accounts[2], wait for the second pill to appear
        await selectAccountListItems(user, [1], 2);

        expect(getAccountListItems()).toHaveLength(1);
        expect(getAccountListItems()[0]).toHaveTextContent(accounts[1].label);
      });

      it("adds selected accounts as pills", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts([accounts[0].address.pkh]));
        render(<TestComponent />, { store });

        // select accounts[2], wait for the second pill to appear
        await selectAccountListItems(user, [1], 2);

        expect(screen.getAllByTestId("account-pill")).toHaveLength(2);
        const pills = screen.getAllByTestId("account-pill");
        expect(pills[0]).toHaveTextContent(accounts[0].label); // preselected
        expect(pills[1]).toHaveTextContent(accounts[2].label); // added in a test
      });

      it("adds selected accounts to url params", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts([accounts[0].address.pkh]));
        render(<TestComponent />, { store });

        // select accounts[2], wait for the second pill to appear
        await selectAccountListItems(user, [1], 2);

        const { result: routerHook2 } = renderHook(() => useAccountsSearchParam());
        const [searchAccounts] = routerHook2.current;

        expect(searchAccounts).toEqual([accounts[0].address.pkh, accounts[2].address.pkh]);
      });

      it("removes pre-selected account pills on click", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts([accounts[0].address.pkh, accounts[2].address.pkh]));
        render(<TestComponent />, { store });

        await act(() => user.click(screen.getAllByTestId("xmark-icon-path")[0]!));

        expect(screen.getAllByTestId("account-pill")).toHaveLength(1);
        expect(screen.getByTestId("account-pill")).toHaveTextContent(accounts[2].label);
      });

      it("removes newly added account pills on click", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts([accounts[2].address.pkh]));
        render(<TestComponent />, { store });
        // select accounts[0], wait for the second pill to appear
        await selectAccountListItems(user, [0], 2);

        // remove last added account - accounts[0]
        await act(() => user.click(screen.getAllByTestId("xmark-icon-path")[1]!));

        expect(screen.getAllByTestId("account-pill")).toHaveLength(1);
        expect(screen.getByTestId("account-pill")).toHaveTextContent(accounts[2].label);
      });

      it("removes un-selected pre-selected accounts from url params on removing selection", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts([accounts[2].address.pkh]));
        render(<TestComponent />, { store });
        // select accounts[0], wait for the second pill to appear
        await selectAccountListItems(user, [0], 2);

        // remove first added account - accounts[2]
        await act(() => user.click(screen.getAllByTestId("xmark-icon-path")[0]!));
        expect(screen.getAllByTestId("account-pill")).toHaveLength(1);

        const { result: routerHook2 } = renderHook(() => useAccountsSearchParam());
        const [searchAccounts] = routerHook2.current;
        expect(searchAccounts).toEqual([accounts[0].address.pkh]);
      });

      it("removes un-selected newly-added accounts from url params on removing selection", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts([accounts[2].address.pkh]));
        render(<TestComponent />, { store });
        // select accounts[0], wait for the second pill to appear
        await selectAccountListItems(user, [0], 2);

        // remove last added account - accounts[0]
        await act(() => user.click(screen.getAllByTestId("xmark-icon-path")[1]!));
        expect(screen.getAllByTestId("account-pill")).toHaveLength(1);

        const { result: routerHook2 } = renderHook(() => useAccountsSearchParam());
        const [searchAccounts] = routerHook2.current;
        expect(searchAccounts).toEqual([accounts[2].address.pkh]);
      });

      it("makes accounts from removed pre-selected account pills available for selection", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts([accounts[0].address.pkh, accounts[2].address.pkh]));
        render(<TestComponent />, { store });

        await act(() => user.click(screen.getAllByTestId("xmark-icon-path")[0]!));

        expect(getAccountListItems()).toHaveLength(2);
        expect(getAccountListItems()[0]).toHaveTextContent(accounts[0].label);
        expect(getAccountListItems()[1]).toHaveTextContent(accounts[1].label);
      });

      it("makes accounts from removed newly added account pills available for selection", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts([accounts[2].address.pkh]));
        render(<TestComponent />, { store });
        // select accounts[0], wait for the second pill to appear
        await selectAccountListItems(user, [0], 2);

        // remove last added account - accounts[0]
        await act(() => user.click(screen.getAllByTestId("xmark-icon-path")[1]!));

        expect(getAccountListItems()).toHaveLength(2);
        expect(getAccountListItems()[0]).toHaveTextContent(accounts[0].label);
        expect(getAccountListItems()[1]).toHaveTextContent(accounts[1].label);
      });

      it("restores accounts url param if cleared externally while filter stays active", async () => {
        const user = userEvent.setup();
        const { result: routerHook } = renderHook(() => useAccountsSearchParam());
        const [, setAccounts] = routerHook.current;
        await act(() => setAccounts([accounts[0].address.pkh]));

        const TestWithNavLink = () => {
          const { accountsFilter } = useAccountsFilter();
          return (
            <>
              <Link to="/">Clear search</Link>
              {accountsFilter}
            </>
          );
        };

        render(<TestWithNavLink />, { store });

        await act(() => user.click(screen.getByRole("link", { name: "Clear search" })));

        await waitFor(() => {
          expect(window.location.hash).toContain(`accounts=${accounts[0].address.pkh}`);
        });
      });
    });
  });
});
